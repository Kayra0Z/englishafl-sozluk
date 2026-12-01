import { ImportError, type ImportErrorCode, type ImportedBook } from "../model";
import { importTxt } from "./txt";

export interface TxtRequest {
  bytes: Uint8Array;
  fileName: string;
}

export type TxtResponse = { ok: true; book: ImportedBook } | { ok: false; code: ImportErrorCode };

self.onmessage = (e: MessageEvent<TxtRequest>) => {
  let response: TxtResponse;
  try {
    response = { ok: true, book: importTxt(e.data.bytes, e.data.fileName) };
  } catch (error) {
    response = { ok: false, code: error instanceof ImportError ? error.code : "corrupt" };
  }
  self.postMessage(response);
};
