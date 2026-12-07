import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cleanOptionalText, cleanRequiredText, RESEARCH_DESCRIPTION_MAX, RESEARCH_TITLE_MAX } from "@/lib/research-policy";
import { validIdempotencyKey } from "@/lib/sync-policy";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "请先登录" }, { status: 401 });
  const collections = await prisma.researchCollection.findMany({ where: { userId: user.id }, select: { id: true, title: true }, orderBy: { updatedAt: "desc" } });
  return Response.json({ collections });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => null);
  const title = cleanRequiredText(body?.title, RESEARCH_TITLE_MAX);
  const description = cleanOptionalText(body?.description, RESEARCH_DESCRIPTION_MAX);
  if (!title) return Response.json({ error: "请输入专题名称" }, { status: 400 });
  const key = request.headers.get("idempotency-key");
  if (key !== null && !validIdempotencyKey(key)) return Response.json({ error: "无效幂等键" }, { status: 400 });
  // Scope keyed creates to the authenticated owner using the existing primary key.
  const id = key ? createHash("sha256").update(JSON.stringify([user.id, key])).digest("hex") : undefined;
  let collection;
  try {
    collection = await prisma.researchCollection.create({ data: { id, userId: user.id, title, description } });
  } catch (error) {
    if (!id || !(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
    collection = await prisma.researchCollection.findUnique({ where: { id } });
    if (!collection || collection.userId !== user.id || collection.title !== title || collection.description !== description) {
      return Response.json({ error: "幂等键已用于其他专题创建请求" }, { status: 409 });
    }
  }
  return Response.json({ ok: true, collection }, { status: 201 });
}
