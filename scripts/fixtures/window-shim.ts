// Browser shim, imported first by the SSR entry: the shell hooks read
// window.location/localStorage during render; effects (fetch, sockets)
// never run under renderToString.

const shim = {
  localStorage: {
    getItem: () => null,
    removeItem: () => {},
    setItem: () => {}
  },
  location: { hash: "#public-api", protocol: "file:" }
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).window = shim;

export {};
