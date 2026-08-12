import { source } from "@/lib/source";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  if (!request || !request.url) {
    return NextResponse.json([]);
  }

  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("query") || "").toLowerCase().trim();

  const pages = source.getPages();
  const results = pages
    .filter((page) => {
      if (!query) return true;
      const titleMatch = page.data.title.toLowerCase().includes(query);
      const descMatch =
        page.data.description &&
        page.data.description.toLowerCase().includes(query);
      return titleMatch || descMatch;
    })
    .map((page) => ({
      id: page.url,
      title: page.data.title,
      url: page.url,
      content: page.data.description || page.data.title,
    }));

  return NextResponse.json(results);
}
