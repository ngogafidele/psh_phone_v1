// `pdfkit` ships no type declarations of its own, and TypeScript is in strict
// mode, so the import needs a shape from somewhere.
//
// This is a deliberately minimal stand-in covering only the calls this project
// makes — the chainable text/table primitives used by the student roster PDF,
// and the logo image on the permission slip.
// If you would rather use the maintained definitions, run
//   npm i -D @types/pdfkit
// and delete this file — nothing else needs to change.

declare module "pdfkit" {
  import type { Readable } from "node:stream";

  interface TextOptions {
    width?: number;
    align?: "left" | "center" | "right" | "justify";
    lineBreak?: boolean;
    continued?: boolean;
    ellipsis?: boolean | string;
    /** Caps the text block; with `ellipsis`, what does not fit is cut. */
    height?: number;
    /** Extra space between wrapped lines, in points. */
    lineGap?: number;
  }

  interface ImageOptions {
    /** Scales the image to fit inside [width, height], keeping its shape. */
    fit?: [number, number];
    /** Scales the image to this height, its width following its shape. */
    height?: number;
    align?: "left" | "center" | "right";
    valign?: "top" | "center" | "bottom";
  }

  interface DocumentOptions {
    size?: string | [number, number];
    layout?: "portrait" | "landscape";
    margin?: number;
    margins?: { top: number; bottom: number; left: number; right: number };
    bufferPages?: boolean;
    info?: Record<string, string>;
    autoFirstPage?: boolean;
  }

  /** An image parsed by `openImage`; its pixel size. */
  interface PDFImage {
    readonly width: number;
    readonly height: number;
  }

  class PDFDocument extends Readable {
    constructor(options?: DocumentOptions);

    readonly page: {
      width: number;
      height: number;
      margins: { top: number; bottom: number; left: number; right: number };
    };

    x: number;
    y: number;

    addPage(options?: DocumentOptions): this;
    font(source: string): this;
    fontSize(size: number): this;
    fillColor(color: string): this;
    strokeColor(color: string): this;
    lineWidth(width: number): this;

    text(text: string, options?: TextOptions): this;
    text(text: string, x: number, y?: number, options?: TextOptions): this;

    moveDown(lines?: number): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    rect(x: number, y: number, width: number, height: number): this;
    roundedRect(x: number, y: number, width: number, height: number, radius?: number): this;
    /** Dashes every line stroked after it until `undash`. */
    dash(length: number, options?: { space?: number; phase?: number }): this;
    undash(): this;
    stroke(color?: string): this;
    fill(color?: string): this;

    /** Saves and restores the graphics state, e.g. around a rotation. */
    save(): this;
    restore(): this;
    /** Rotates what is drawn next by `angle` degrees about `origin`. */
    rotate(angle: number, options?: { origin?: [number, number] }): this;

    /**
     * PNG or JPEG bytes, or an image from `openImage`. Throws on anything
     * else. Bytes are parsed and stored afresh on every call; an opened image
     * is stored in the file once, however many pages draw it.
     */
    image(src: Buffer | PDFImage, x: number, y: number, options?: ImageOptions): this;

    /** Parses PNG or JPEG bytes once, to draw with `image` on many pages. Throws on anything else. */
    openImage(src: Buffer): PDFImage;

    widthOfString(text: string, options?: TextOptions): number;
    heightOfString(text: string, options?: TextOptions): number;
    /** One line of the current font and size, in points; with `true`, plus the line gap. */
    currentLineHeight(includeGap?: boolean): number;

    /** Requires `bufferPages: true`; used to number pages in a second pass. */
    bufferedPageRange(): { start: number; count: number };
    switchToPage(page: number): this;

    end(): void;
  }

  export = PDFDocument;
}
