/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // La vista previa de /viaje-sano (opengraph-image) lee la tipografía y el sello del disco: que viajen en el deploy.
  outputFileTracingIncludes: {
    "/viaje-sano/opengraph-image": ["./assets/og/**", "./public/brand/logo-seal.svg"],
  },
};

export default nextConfig;
