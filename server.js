const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(process.env.PORT || 5173),
  fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/fflate.js")
      return new Response(Bun.file("node_modules/fflate/esm/browser.js"));
    if (path === "/") return new Response(Bun.file("index.html"));
    if (["/app.js", "/files.js", "/style.css", "/photos.svg"].includes(path))
      return new Response(Bun.file(path.slice(1)));
    return new Response("Not found", { status: 404 });
  },
});
console.log(server.url.href);
