self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.pathname !== "/oku/paylas") return;
  event.respondWith(
    (async () => {
      try {
        const data = await event.request.formData();
        await caches.delete("share-target");
        const cache = await caches.open("share-target");
        const files = data.getAll("books").filter((f) => f instanceof File && f.size > 0);
        await Promise.all(
          files.map((file, i) =>
            cache.put(
              `/share-target/file/${i}`,
              new Response(file, { headers: { "content-type": file.type, "x-name": encodeURIComponent(file.name) } }),
            ),
          ),
        );
        const text = ["title", "text", "url"]
          .map((name) => data.get(name))
          .filter((value) => typeof value === "string" && value.trim())
          .join("\n");
        if (text) await cache.put("/share-target/text", new Response(text));
      } catch {}
      return Response.redirect("/oku?ac=paylasim", 303);
    })(),
  );
});
