const ORIGIN = "https://mianfeichoujiang.pages.dev";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = "mianfeichoujiang.pages.dev";

    const headers = new Headers(request.headers);
    headers.set("host", "mianfeichoujiang.pages.dev");

    const res = await fetch(url.toString(), {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      redirect: "manual",
    });

    const out = new Headers(res.headers);
    const loc = out.get("location");
    if (loc) {
      out.set("location", loc.replace(ORIGIN, "https://mianfeichoujiang.com"));
    }

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: out,
    });
  },
};
