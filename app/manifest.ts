import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MyPlanner — مدیریت شخصی من",
    short_name: "MyPlanner",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    lang: "fa",
    dir: "rtl",
    background_color: "#f5f5ef",
    theme_color: "#193e33",
    icons: [192, 512].map((n) => ({
      src: "/icons/icon-" + n + ".png",
      sizes: n + "x" + n,
      type: "image/png",
      purpose: "maskable",
    })),
  };
}
