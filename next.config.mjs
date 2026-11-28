/** @type {import('next').NextConfig} */
const nextConfig = {
  // The storefront is plain HTML/CSS/JS served from /public.
  async rewrites() {
    return [
      { source: "/", destination: "/index.html" },
      { source: "/checkout", destination: "/checkout.html" },
      { source: "/rastreio", destination: "/rastreio.html" },
      { source: "/pagar", destination: "/pagar.html" },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
