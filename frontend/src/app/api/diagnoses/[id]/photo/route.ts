import { authorizedFetch } from "../../../../../services/django";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[1-9]\d{0,15}$/.test(id)) return new Response(null, { status: 404 });
  const size = new URL(request.url).searchParams.get("size") === "thumbnail" ? "?size=thumbnail" : "";
  const photo = await authorizedFetch(`/diagnoses/${id}/image${size}`);
  if (!photo.ok) return new Response(null, { status: photo.status });
  return new Response(photo.body, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
