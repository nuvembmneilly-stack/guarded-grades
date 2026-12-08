import "@testing-library/jest-dom";

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});

// Mock Canvas 2D context for jsdom environment in tests
if (typeof HTMLCanvasElement !== "undefined") {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type: string, ...args: any[]) {
    if (type === "2d") {
      const el = this as any;
      if (!el._mockFillStyle) el._mockFillStyle = "rgb(128, 128, 128)";

      return {
        canvas: this,
        get fillStyle() {
          return el._mockFillStyle;
        },
        set fillStyle(val: any) {
          el._mockFillStyle = String(val);
        },
        fillRect: (_x: number, _y: number, _w: number, _h: number) => {},
        drawImage: (img: any, _dx: number, _dy: number, _dw?: number, _dh?: number) => {
          if (img && img._mockFillStyle) {
            el._mockFillStyle = img._mockFillStyle;
          }
        },
        beginPath: () => {},
        arc: () => {},
        fill: () => {},
        getImageData: (x: number, y: number, w: number, h: number) => {
          const total = w * h * 4;
          const data = new Uint8ClampedArray(total);
          let r = 128, g = 128, b = 128;
          const match = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(el._mockFillStyle);
          if (match) {
            r = parseInt(match[1]);
            g = parseInt(match[2]);
            b = parseInt(match[3]);
          } else if (el._mockFillStyle.includes("240")) {
            r = 240; g = 240; b = 240;
          } else if (el._mockFillStyle.includes("10")) {
            r = 10; g = 10; b = 10;
          }
          for (let i = 0; i < total; i += 4) {
            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
            data[i + 3] = 255;
          }
          return {
            data,
            width: w,
            height: h,
          };
        },
      } as any;
    }
    return originalGetContext ? (originalGetContext as any).call(this, type, ...args) : null;
  } as any;
}
