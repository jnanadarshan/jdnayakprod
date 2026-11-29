import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const metadataDefinition = () =>
  z
    .object({
      title: z.string().optional(),
      ignoreTitleTemplate: z.boolean().optional(),

      canonical: z.string().url().optional(),

      robots: z
        .object({
          index: z.boolean().optional(),
          follow: z.boolean().optional(),
        })
        .optional(),

      description: z.string().optional(),

      openGraph: z
        .object({
          url: z.string().optional(),
          siteName: z.string().optional(),
          images: z
            .array(
              z.object({
                url: z.string(),
                width: z.number().optional(),
                height: z.number().optional(),
              })
            )
            .optional(),
          locale: z.string().optional(),
          type: z.string().optional(),
        })
        .optional(),

      twitter: z
        .object({
          handle: z.string().optional(),
          site: z.string().optional(),
          cardType: z.string().optional(),
        })
        .optional(),
    })
    .optional();

const postCollection = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/post' }),
  schema: z.object({
    publishDate: z.date().optional(),
    updateDate: z.date().optional(),
    draft: z.boolean().optional(),

    title: z.string(),
    excerpt: z.string().optional(),
    image: z.string().optional(),

    category: z.string().optional(),
    tags: z.array(z.string()).optional(),
    author: z.string().optional(),

    metadata: metadataDefinition(),
  }),
});

const appsCollection = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/apps' }),
  schema: z.object({
    title: z.string(),
    summary: z.string(),
    type: z.enum(['mes', 'analytics', '3d', 'other']).default('other'),
    status: z.enum(['live', 'prototype', 'planned']).default('prototype'),
    order: z.number().default(100),
    draft: z.boolean().optional(),
    // Reachable by direct link only: left off the Apps page and llms.txt.
    unlisted: z.boolean().default(false),
    image: z.string().optional(),
    tags: z.array(z.string()).optional(),
    appUrl: z.string().url().optional(),
    embedUrl: z.string().url().optional(),
    repo: z.string().url().optional(),
    // Has its own full-screen page at src/pages/apps/<id>/; the generic detail page is skipped.
    standalone: z.boolean().default(false),
  }),
});

export const collections = {
  post: postCollection,
  apps: appsCollection,
};
