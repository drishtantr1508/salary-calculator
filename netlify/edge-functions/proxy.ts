export default async (request: Request) => {
  const url = new URL(request.url);
  const upstreamUrl = `http://35.184.166.81:8001${url.pathname}${url.search}`;

  const headers = new Headers(request.headers);
  headers.set("Host", "35.184.166.81:8001");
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
