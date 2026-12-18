import React from "react";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedAppBySlug } from "@/lib/db";
import { PublishedAppClient } from "@/components/PublishedAppClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublishedAppBySlug(slug);
  if (!data) {
    return { title: "App Not Found — Atoms" };
  }
  return {
    title: data.project.seoTitle || data.project.title,
    description:
      data.project.seoDescription ||
      data.project.description ||
      "Built with Atoms Multi-Agent Platform",
  };
}

export default async function PublishedAppPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await getPublishedAppBySlug(slug);
  if (!data) {
    notFound();
  }

  return (
    <PublishedAppClient
      projectId={data.project.id}
      projectTitle={data.project.title}
      files={data.version.files}
      entryFile={data.version.entryFile}
    />
  );
}
