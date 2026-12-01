import type { Locator } from "../../lib/db";
import { haptic } from "../../lib/platform";
import { type Callbacks, Engine, type EngineBook, type Folio } from "./engine";
import { locatorOf, pageIn, progressAt, rectOfOffset, textOffsetAt } from "./position";

const SPREAD_MIN = 840;
const EDGE_MIN = 48;
const SWIPE_SLOP = 10;
const LONG_PRESS = 350;
const FLICK = 0.35;
const WHEEL_STEP = 40;
const WHEEL_REST = 160;
const QUEUED_TURN = 1000;

const RELEASE_EASE = "cubic-bezier(0.25, 0.9, 0.3, 1)";
const RELEASE_MS = { min: 160, max: 380 };

export function pagesIn(box: HTMLElement, width: number): number {
  const end = box.lastElementChild ? [...box.lastElementChild.getClientRects()].at(-1) : undefined;
  if (!end || !width) return 1;
  return Math.max(1, Math.ceil((end.right - box.getBoundingClientRect().left - 1) / width));
}

export class PageEngine extends Engine {
  private readonly observer: ResizeObserver;

  private width = 0;

  private current = 0;
  private index = 0;

  private counts = new Map<number, number>();
  private origins = new Map<number, number>();

  private known: readonly number[] = [];
  private edge = EDGE_MIN;
  private anchor: Locator | null = null;
  private target: { locator: Locator; save: boolean } | null = null;
  private landed: (() => void) | null = null;
  private pending: number | undefined;

  private queued: { by: number; time: number } | null = null;
  private touch: {
    id: number;
    x: number;
    y: number;
    time: number;
    dx: number;
    lastX: number;
    lastTime: number;
    velocity: number;
    isSwiping: boolean;
  } | null = null;
  private swipedAt = Number.NEGATIVE_INFINITY;

  private release: number | undefined;
  private wheel = 0;
  private isWheelSpent = false;
  private wheelTimer = 0;

  constructor(book: EngineBook, scroller: HTMLElement, on: Callbacks) {
    super(book, scroller, on);
    scroller.style.overflow = "clip";
    scroller.style.position = "relative";
    this.size();
    this.observer = new ResizeObserver(() => this.restyle(() => undefined));
    this.observer.observe(scroller);
    scroller.addEventListener("pointerdown", this.onPointerDown);
    scroller.addEventListener("pointermove", this.onPointerMove);
    scroller.addEventListener("pointerup", this.onPointerUp);
    scroller.addEventListener("pointercancel", this.onPointerUp);
    scroller.addEventListener("click", this.onClick, true);
    scroller.addEventListener("wheel", this.onWheel, { passive: true });
    scroller.addEventListener("load", this.onLoad, true);
    document.fonts.addEventListener("loadingdone", this.onFonts);
  }

  override destroy(): void {
    super.destroy();
    clearTimeout(this.wheelTimer);
    this.observer.disconnect();
    const { scroller } = this;
    scroller.removeEventListener("pointerdown", this.onPointerDown);
    scroller.removeEventListener("pointermove", this.onPointerMove);
    scroller.removeEventListener("pointerup", this.onPointerUp);
    scroller.removeEventListener("pointercancel", this.onPointerUp);
    scroller.removeEventListener("click", this.onClick, true);
    scroller.removeEventListener("wheel", this.onWheel);
    scroller.removeEventListener("load", this.onLoad, true);
    document.fonts.removeEventListener("loadingdone", this.onFonts);
    for (const name of ["overflow", "position", "--pw", "--ph", "--columns"]) scroller.style.removeProperty(name);
    const strip = this.strip();
    if (!strip) return;
    for (const name of ["transform", "transition"]) strip.style.removeProperty(name);
    for (const box of this.boxes()) box.style.removeProperty("left");
  }

  async jump(locator: Locator, { save = true }: { save?: boolean } = {}): Promise<void> {
    const section = Math.max(0, Math.min(this.last, locator.section));
    const target = { ...locator, section };
    if (Math.abs(section - this.current) <= 1 && this.section(section)) {
      this.show(target);
      if (save) this.schedule();
      this.follow();
      return;
    }
    const token = ++this.request;
    this.queued = null;
    const sections = await this.load(section, new Map());
    if (token !== this.request || this.isDestroyed) return;
    this.target = { locator: target, save };
    this.pending = undefined;
    this.current = section;
    this.origins.clear();
    this.landed?.();
    const landed = new Promise<void>((resolve) => {
      this.landed = resolve;
    });
    this.emit({ lo: Math.max(0, section - 1), hi: Math.min(this.last, section + 1), current: section }, sections);
    return landed;
  }

  afterRender(): void {
    if (!this.width) this.size();
    const target = this.target;
    this.layout();
    if (target) {
      this.target = null;
      this.show(target.locator);
      if (target.save) this.schedule();
      this.landed?.();
      this.landed = null;
    } else {
      this.realign();
    }
    const queued = this.queued;
    this.queued = null;
    if (queued && performance.now() - queued.time < QUEUED_TURN && this.canTurn(queued.by)) this.turn(queued.by);
  }

  restyle(apply: () => void): void {
    const at = this.anchor ?? this.locator();
    apply();
    if (!this.size() || !this.view) return;
    this.origins.clear();
    this.layout();
    if (at && this.section(at.section)) this.show(at);
    else this.draw();
  }

  locator(): Locator | undefined {
    const section = this.section(this.current);
    if (!section || !this.scroller.isConnected || !this.width) return undefined;
    const blocks = section.querySelectorAll<HTMLElement>(":scope > [data-b]");
    const edge =
      section.getBoundingClientRect().left + Math.min(this.index, this.countOf(this.current) - 1) * this.width;
    const endsBefore = (block: HTMLElement | undefined) => {
      const box = block ? [...block.getClientRects()].at(-1) : undefined;
      return box !== undefined && box.right <= edge;
    };

    let lo = 0;
    let hi = blocks.length - 1;
    if (hi < 0) return undefined;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (endsBefore(blocks[mid])) lo = mid + 1;
      else hi = mid;
    }
    const block = blocks[lo];
    if (!block) return undefined;

    if (this.index >= this.countOf(this.current))
      return locatorOf(block, Math.max(0, (block.textContent?.length ?? 0) - 1));
    const starts = block.getClientRects()[0];
    return locatorOf(block, starts && starts.left < edge ? textOffsetAt(block, edge, "right") : 0);
  }

  turn(by: number): void {
    if (!this.view || !this.width) return;
    if (!this.canTurn(by)) {
      const ahead = this.current + by;
      this.queued = ahead >= 0 && ahead <= this.last ? { by, time: performance.now() } : null;
      this.draw(true);
      return;
    }
    const next = this.index + by;
    if (next >= 0 && next <= this.lastIndex()) this.index = next;
    else if (by > 0) {
      this.current += 1;
      this.index = 0;
    } else {
      this.current -= 1;
      this.index = this.countOf(this.current) - 1;
    }
    this.draw(true);
    this.anchor = this.locator() ?? null;
    this.on.folio?.(this.folio());
    this.on.scrolled(by * this.width);
    this.schedule();
    this.follow();
  }

  async jumpToPage(page: number): Promise<boolean> {
    const at = pageIn(this.known, page);
    if (!at) return false;
    await this.jump({ section: at.section, block: 0, offset: 0 });
    if (this.isDestroyed || this.current !== at.section) return true;
    this.index = Math.min(at.index, this.lastIndex());
    this.draw();
    this.anchor = this.locator() ?? null;
    this.on.folio?.(this.folio());
    this.schedule();
    return true;
  }

  setCounts(counts: readonly number[]): void {
    this.known = counts;
    this.on.folio?.(this.folio());
  }

  edgeAt(x: number): number {
    const { left, right } = this.scroller.getBoundingClientRect();
    if (x < left + this.edge) return -1;
    if (x > right - this.edge) return 1;
    return 0;
  }

  private strip() {
    return this.scroller.querySelector<HTMLElement>("[data-page]");
  }

  private section(index: number) {
    return this.scroller.querySelector<HTMLElement>(`[data-page] > [data-s="${index}"]`);
  }

  private boxes() {
    return this.scroller.querySelectorAll<HTMLElement>("[data-page] > :is([data-s], [data-end])");
  }

  private countOf(section: number) {
    return this.counts.get(section) ?? 1;
  }

  private originOf(section: number) {
    return this.origins.get(section) ?? 0;
  }

  private lastIndex() {
    const hasEnd = this.current === this.last && this.scroller.querySelector("[data-page] > [data-end]") !== null;
    return this.countOf(this.current) - (hasEnd ? 0 : 1);
  }

  private canTurn(by: number) {
    const next = this.index + by;
    return (next >= 0 && next <= this.lastIndex()) || this.section(this.current + by) !== null;
  }

  private size(): boolean {
    const { width, height } = this.scroller.getBoundingClientRect();
    if (width === 0 || height === 0) return false;
    this.width = width;

    this.scroller.style.setProperty("--pw", `${width}px`);
    this.scroller.style.setProperty("--ph", `${height}px`);
    this.scroller.style.setProperty("--columns", width >= SPREAD_MIN && width > height ? "2" : "1");
    return true;
  }

  private layout() {
    const sections = new Map<number, HTMLElement>();
    for (const box of this.boxes()) if (box.dataset.s !== undefined) sections.set(Number(box.dataset.s), box);
    this.counts.clear();
    for (const [index, box] of sections) this.counts.set(index, pagesIn(box, this.width));
    const start = this.originOf(this.current);
    this.origins.clear();
    this.origins.set(this.current, start);
    for (let i = this.current + 1; sections.has(i); i++)
      this.origins.set(i, this.originOf(i - 1) + this.countOf(i - 1));
    for (let i = this.current - 1; sections.has(i); i--) this.origins.set(i, this.originOf(i + 1) - this.countOf(i));
    for (const [index, box] of sections) box.style.left = `${this.originOf(index) * this.width}px`;
    const end = this.scroller.querySelector<HTMLElement>("[data-page] > [data-end]");
    if (end) end.style.left = `${(this.originOf(this.last) + this.countOf(this.last)) * this.width}px`;
    const current = sections.get(this.current);
    const margin = current ? Number.parseFloat(getComputedStyle(current).paddingLeft) || 0 : 0;
    this.edge = Math.max(EDGE_MIN, margin);
  }

  private pageOf(at: Locator) {
    const box = this.section(at.section);
    const block = box?.querySelector(`:scope > [data-b="${at.block}"]`);
    const rect = block && (at.offset > 0 ? rectOfOffset(block, at.offset) : block.getClientRects()[0]);
    if (!box || !rect || !this.width) return 0;
    const page = Math.floor((rect.left - box.getBoundingClientRect().left) / this.width);
    return Math.max(0, Math.min(this.countOf(at.section) - 1, page));
  }

  private show(at: Locator) {
    this.current = at.section;
    this.index = this.pageOf(at);
    this.anchor = at;
    this.draw();
    this.on.folio?.(this.folio());
  }

  private realign() {
    const at = this.anchor;
    if (at && at.section === this.current && this.section(at.section)) {
      const index = this.pageOf(at);
      if (index !== this.index) {
        this.index = index;
        this.on.folio?.(this.folio());
      }
    }
    this.draw();
  }

  private draw(animate = false, drag = 0) {
    const strip = this.strip();
    if (!strip) return;
    const page = this.originOf(this.current) + this.index;
    const x = -page * this.width + drag;
    const hit = strip.querySelector<HTMLElement>(":scope > [data-hit]");
    if (hit) hit.style.left = `${page * this.width}px`;
    const isSmooth = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = this.release === undefined ? "var(--motion-page)" : `${this.release}ms ${RELEASE_EASE}`;
    this.release = undefined;
    strip.style.transition = isSmooth ? `transform ${motion}` : "none";
    strip.style.transform = `translate3d(${x}px, 0, 0)`;
    const seam = strip.querySelector<HTMLElement>(":scope > [data-seam]");
    if (!seam) return;
    seam.style.transition = isSmooth ? `opacity ${motion}` : "none";
    if (drag !== 0) {
      seam.style.transform = `translate3d(${(page + (drag < 0 ? 1 : 0)) * this.width}px, 0, 0)`;
    }
    seam.style.opacity = String(Math.min(1, Math.abs(drag) / (this.width / 2)));
  }

  private releaseDuration(dx: number, velocity: number, isTurning: boolean) {
    const left = isTurning ? this.width - Math.abs(dx) : Math.abs(dx);
    const ms = (3.6 * left) / Math.max(Math.abs(velocity), 0.3);
    return Math.round(Math.max(RELEASE_MS.min, Math.min(RELEASE_MS.max, ms)));
  }

  private follow() {
    if (!this.view || this.current === this.view.current || this.current === this.pending) return;
    const current = this.current;
    const token = ++this.request;
    this.pending = current;
    void this.load(current, this.view.sections).then((sections) => {
      if (token !== this.request || this.isDestroyed) return;
      this.pending = undefined;
      this.emit({ lo: Math.max(0, current - 1), hi: Math.min(this.last, current + 1), current }, sections);
    });
  }

  protected settle() {
    const locator = this.locator();
    if (!locator || this.isDestroyed) return;
    const isAtEnd = this.current === this.last && this.index >= this.countOf(this.last) - 1;
    const blocks = this.view?.sections.get(locator.section)?.blocks ?? [];
    this.on.settled(locator, isAtEnd ? 1 : progressAt(this.book.sectionChars, locator, blocks));
  }

  private folio(): Folio | undefined {
    if (this.known.length < this.current) return undefined;
    const pagesOf = (section: number) => this.counts.get(section) ?? this.known[section] ?? 1;
    let before = 0;
    for (let s = 0; s < this.current; s++) before += pagesOf(s);
    const page = before + Math.min(this.index, pagesOf(this.current) - 1) + 1;
    const left = this.chapterLeft(page, before, pagesOf);
    if (this.known.length < this.book.sectionCount) return { page, left: left ?? undefined };
    let pages = 0;
    for (let s = 0; s < this.book.sectionCount; s++) pages += pagesOf(s);
    return { page, pages, left: left === null ? pages - page : left };
  }

  private chapterLeft(page: number, before: number, pagesOf: (section: number) => number): number | null | undefined {
    const isCounted = (section: number) => section < this.known.length || this.counts.has(section);
    let start = before;
    let s = this.current;
    for (const { locator } of this.book.toc) {
      if (locator.section < this.current) continue;
      for (; s < locator.section; s++) {
        if (!isCounted(s)) return undefined;
        start += pagesOf(s);
      }
      let first = start + 1;
      if (locator.block > 0 || locator.offset > 0) {
        if (!this.section(locator.section)) return undefined;
        first += this.pageOf(locator);
      }
      if (first > page) return first - page - 1;
    }
    return null;
  }

  private isOnPage(e: Event) {
    return e.target instanceof Node && this.strip()?.contains(e.target) === true;
  }

  private onPointerDown = (e: PointerEvent) => {
    const isSelecting = getSelection()?.isCollapsed === false;
    this.touch =
      e.pointerType === "mouse" || !e.isPrimary || isSelecting || !this.isOnPage(e)
        ? null
        : {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            time: e.timeStamp,
            dx: 0,
            lastX: e.clientX,
            lastTime: e.timeStamp,
            velocity: 0,
            isSwiping: false,
          };
  };

  private onPointerMove = (e: PointerEvent) => {
    const touch = this.touch;
    if (!touch || e.pointerId !== touch.id) return;
    const dx = e.clientX - touch.x;
    const dy = e.clientY - touch.y;
    if (!touch.isSwiping) {
      if (Math.hypot(dx, dy) < SWIPE_SLOP) return;

      const isHeld = e.timeStamp - touch.time > LONG_PRESS;
      if (Math.abs(dy) > Math.abs(dx) || isHeld || getSelection()?.isCollapsed === false) {
        this.touch = null;
        return;
      }
      touch.isSwiping = true;
      try {
        this.scroller.setPointerCapture(e.pointerId);
      } catch {}
    }
    const elapsed = e.timeStamp - touch.lastTime;
    if (elapsed > 0) touch.velocity = (e.clientX - touch.lastX) / elapsed;
    touch.lastX = e.clientX;
    touch.lastTime = e.timeStamp;

    touch.dx = this.canTurn(dx < 0 ? 1 : -1) ? dx : dx / 4;
    this.draw(false, touch.dx);
  };

  private onPointerUp = (e: PointerEvent) => {
    const touch = this.touch;
    if (!touch || e.pointerId !== touch.id) return;
    this.touch = null;
    if (!touch.isSwiping) return;
    this.swipedAt = e.timeStamp;
    const by = touch.dx < 0 ? 1 : -1;
    const isFar = Math.abs(touch.dx) > this.width / 4;
    const isFlick = Math.abs(touch.velocity) > FLICK && Math.sign(touch.velocity) === Math.sign(touch.dx);
    const isTurning = e.type === "pointerup" && (isFar || isFlick) && this.canTurn(by);
    this.release = this.releaseDuration(touch.dx, touch.velocity, isTurning);
    if (isTurning) {
      haptic(4);
      this.turn(by);
    } else this.draw(true);
  };

  private onClick = (e: MouseEvent) => {
    if (e.timeStamp - this.swipedAt > 400) return;
    e.stopPropagation();
    e.preventDefault();
  };

  private onWheel = (e: WheelEvent) => {
    if (e.ctrlKey || !this.isOnPage(e)) return;
    clearTimeout(this.wheelTimer);
    this.wheelTimer = window.setTimeout(() => {
      this.wheel = 0;
      this.isWheelSpent = false;
    }, WHEEL_REST);
    if (this.isWheelSpent) return;
    this.wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(this.wheel) < WHEEL_STEP) return;
    this.isWheelSpent = true;
    this.turn(Math.sign(this.wheel));
  };

  private onLoad = (e: Event) => {
    if (!this.view || !this.isOnPage(e)) return;
    this.layout();
    this.realign();
  };

  private onFonts = () => this.restyle(() => undefined);
}
