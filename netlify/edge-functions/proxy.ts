export default async (request: Request) => {
  const url = new URL(request.url);
  const apiPath = url.pathname.replace(/^\/api/, "");
  const upstreamUrl = `http://35.184.166.81:8000/tax-api${apiPath}${url.search}`;

  const headers = new Headers(request.headers);
  headers.set("Host", "35.184.166.81:8000");
  headers.set("X-Netlify-Secret", "sec_drishtant_cloud_proxy_2026_x89");

  const init: RequestInit = {
    method: request.method,
    headers,
  };

  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    // @ts-ignore
    init.duplex = "half";
  }

  const response = await fetch(upstreamUrl, init);

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};
