import { type Book, type BookSection, type Locator, loadSections } from "../../lib/db";
import { blockAt, locatorIn, locatorOf, progressAt, sectionAt, textOffsetAt, topOfOffset } from "./position";

export interface View {
  lo: number;
  hi: number;

  current: number;
  sections: ReadonlyMap<number, BookSection>;

  heights: ReadonlyMap<number, number>;
}

export interface Folio {
  page: number;
  pages?: number;

  left?: number;
}

export interface Callbacks {
  view(view: View): void;

  settled(locator: Locator, progress: number): void;

  scrolled(delta: number): void;

  folio?(folio: Folio | undefined): void;
}

export type EngineBook = Pick<Book, "id" | "sectionCount" | "sectionChars" | "toc">;

const SETTLE_DELAY = 500;

export abstract class Engine {
  protected readonly book: EngineBook;
  protected readonly scroller: HTMLElement;
  protected readonly on: Callbacks;
  protected view: View | undefined;
  protected request = 0;
  protected settleTimer = 0;
  protected isDestroyed = false;

  constructor(book: EngineBook, scroller: HTMLElement, on: Callbacks) {
    this.book = book;
    this.scroller = scroller;
    this.on = on;
  }

  abstract jump(locator: Locator, options?: { save?: boolean }): Promise<void>;

  abstract afterRender(): void;

  abstract restyle(apply: () => void): void;

  abstract locator(): Locator | undefined;
  protected abstract settle(): void;

  turn(_by: number): void {}

  setCounts(_counts: readonly number[]): void {}

  edgeAt(_x: number): number {
    return 0;
  }

  destroy(): void {
    this.isDestroyed = true;
    clearTimeout(this.settleTimer);
  }

  protected get last() {
    return this.book.sectionCount - 1;
  }

  async jumpToFraction(fraction: number): Promise<void> {
    const { section, chars } = sectionAt(this.book.sectionChars, fraction);
    const row = this.view?.sections.get(section) ?? (await loadSections(this.book.id, [section]))[0];
    await this.jump(row ? locatorIn(section, row.blocks, chars) : { section, block: 0, offset: 0 });
  }

  flush(): void {
    if (!this.settleTimer) return;
    clearTimeout(this.settleTimer);
    this.settleTimer = 0;
    this.settle();
  }

  async retry(): Promise<boolean> {
    const view = this.view;
    if (!view) return true;
    const token = ++this.request;
    const sections = await this.load(view.current, new Map());
    if (token !== this.request || this.isDestroyed) return true;
    this.emit({ lo: view.lo, hi: view.hi, current: view.current }, sections);
    return [view.current - 1, view.current, view.current + 1].every((i) => i < 0 || i > this.last || sections.has(i));
  }

  protected async load(current: number, have: ReadonlyMap<number, BookSection>) {
    const wanted = [current - 1, current, current + 1].filter((i) => i >= 0 && i <= this.last && !have.has(i));
    const rows = wanted.length ? await loadSections(this.book.id, wanted).catch(() => []) : [];
    const sections = new Map(have);
    rows.forEach((row, k) => {
      const index = wanted[k];
      if (row && index !== undefined) sections.set(index, row);
    });
    for (const index of sections.keys()) if (Math.abs(index - current) > 2) sections.delete(index);
    return sections;
  }

  protected emit(range: Pick<View, "lo" | "hi" | "current">, sections: ReadonlyMap<number, BookSection>) {
    this.view = { ...range, sections, heights: this.measured() };
    this.on.view(this.view);
  }

  protected measured(): ReadonlyMap<number, number> {
    return new Map();
  }

  protected schedule() {
    clearTimeout(this.settleTimer);
    this.settleTimer = window.setTimeout(() => {
      this.settleTimer = 0;
      this.settle();
    }, SETTLE_DELAY);
  }

  protected blocks() {
    return this.scroller.querySelectorAll<HTMLElement>("[data-s] > [data-b]");
  }
}

export class ScrollEngine extends Engine {
  private readonly observer: ResizeObserver;
  private heights = new Map<number, number>();

  private target: Locator | null = null;
  private shouldSaveTarget = false;
  private landed: (() => void) | null = null;
  private anchor: { element: HTMLElement; top: number } | null = null;
  private pending: number | undefined;
  private frame = 0;
  private lastTop = 0;
  private isObserving = false;

  constructor(book: EngineBook, scroller: HTMLElement, on: Callbacks) {
    super(book, scroller, on);
    this.observer = new ResizeObserver(() => {
      this.measure();
      this.realign();
    });
    scroller.addEventListener("scroll", this.onScroll, { passive: true });
  }

  override destroy(): void {
    super.destroy();
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.scroller.removeEventListener("scroll", this.onScroll);
  }

  async jump(locator: Locator, { save = true }: { save?: boolean } = {}): Promise<void> {
    const section = Math.max(0, Math.min(this.last, locator.section));
    const target = { ...locator, section };
    const view = this.view;
    if (view && Math.abs(section - view.current) <= 1 && view.sections.has(section)) {
      this.scrollTo(target);
      this.capture();
      if (save) this.schedule();
      return;
    }
    const token = ++this.request;
    const sections = await this.load(section, new Map());
    if (token !== this.request || this.isDestroyed) return;
    this.heights.clear();
    this.target = target;
    this.shouldSaveTarget = save;
    this.pending = undefined;
    this.landed?.();
    const landed = new Promise<void>((resolve) => {
      this.landed = resolve;
    });
    this.emit({ lo: Math.max(0, section - 1), hi: Math.min(this.last, section + 1), current: section }, sections);
    return landed;
  }

  afterRender(): void {
    const page = this.page();
    if (page && !this.isObserving) {
      this.observer.observe(page);
      this.isObserving = true;
    }
    this.measure();
    if (this.target) {
      this.scrollTo(this.target);
      this.target = null;
      if (this.shouldSaveTarget) this.schedule();
      this.landed?.();
      this.landed = null;
    } else {
      this.realign();
    }
    this.capture();

    const view = this.view;
    if (view && this.pending === undefined && this.sectionToFollow(view) === view.hi && view.hi !== view.current) {
      void this.follow(view.hi);
    }
  }

  restyle(apply: () => void): void {
    const locator = this.locator();
    apply();
    if (locator) this.scrollTo(locator);
    this.capture();
  }

  locator(): Locator | undefined {
    if (!this.scroller.isConnected || this.scroller.clientHeight === 0) return undefined;
    const line = this.readingLine();
    const element = blockAt(this.blocks(), line);
    if (!element) return undefined;
    return locatorOf(element, element.getBoundingClientRect().top < line ? textOffsetAt(element, line) : 0);
  }

  private async follow(current: number) {
    const token = ++this.request;
    this.pending = current;
    const sections = await this.load(current, this.view?.sections ?? new Map());
    if (token !== this.request || this.isDestroyed) return;
    this.pending = undefined;
    const view = this.view;
    const lo = Math.max(0, current - 1);
    const hi = Math.min(this.last, current + 1);
    this.emit({ lo: Math.min(view?.lo ?? lo, lo), hi: Math.max(view?.hi ?? hi, hi), current }, sections);
  }

  protected override measured(): ReadonlyMap<number, number> {
    return new Map(this.heights);
  }

  private onScroll = () => {
    if (!this.frame) {
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        this.track();
      });
    }
  };

  private track() {
    const top = this.scroller.scrollTop;
    const delta = top - this.lastTop;
    this.lastTop = top;
    this.capture();
    const view = this.view;
    const section = view ? this.sectionToFollow(view) : Number.NaN;
    if (view && Number.isInteger(section) && section !== view.current && section !== this.pending) {
      void this.follow(section);
    }

    if (delta === 0) return;
    this.on.scrolled(delta);
    this.schedule();
  }

  private sectionToFollow(view: View): number {
    const { scrollTop, clientHeight, scrollHeight } = this.scroller;
    if (view.hi < this.last && scrollHeight - scrollTop - clientHeight < clientHeight) return view.hi;
    return Number(this.anchor?.element.parentElement?.dataset.s);
  }

  protected settle() {
    const locator = this.locator();
    if (!locator || this.isDestroyed) return;
    const { scrollTop, clientHeight, scrollHeight } = this.scroller;
    const isAtEnd = this.view?.hi === this.last && scrollTop + clientHeight >= scrollHeight - 4;
    const blocks = this.view?.sections.get(locator.section)?.blocks ?? [];
    this.on.settled(locator, isAtEnd ? 1 : progressAt(this.book.sectionChars, locator, blocks));
  }

  private page() {
    return this.scroller.querySelector<HTMLElement>("[data-page]");
  }

  private readingLine() {
    const page = this.page();
    const inset = page ? Number.parseFloat(getComputedStyle(page).paddingTop) || 0 : 0;
    return this.scroller.getBoundingClientRect().top + inset;
  }

  private scrollTo(locator: Locator) {
    const element = this.scroller.querySelector<HTMLElement>(
      `[data-s="${locator.section}"] > [data-b="${locator.block}"]`,
    );
    if (!element) return;
    const y = locator.offset > 0 ? topOfOffset(element, locator.offset) : element.getBoundingClientRect().top;
    this.adjust(y - this.readingLine());
  }

  private capture() {
    const element = blockAt(this.blocks(), this.readingLine());
    this.anchor = element ? { element, top: element.getBoundingClientRect().top } : null;
  }

  private realign() {
    const anchor = this.anchor;
    if (!anchor?.element.isConnected) return;
    this.adjust(anchor.element.getBoundingClientRect().top - anchor.top);
  }

  private adjust(delta: number) {
    if (Math.abs(delta) < 1) return;
    this.scroller.scrollTop += delta;
    this.lastTop = this.scroller.scrollTop;
  }

  private measure() {
    for (const section of this.scroller.querySelectorAll<HTMLElement>("[data-page] > section[data-s]")) {
      this.heights.set(Number(section.dataset.s), section.offsetHeight);
    }
  }
}
