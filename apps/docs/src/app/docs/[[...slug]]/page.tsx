import { Mermaid } from '@/components/mermaid';
import { docsRoute, docsUrl } from '@/lib/i18n';
import { docsSource } from '@/lib/docs_source';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/page';
import { notFound } from 'next/navigation';

export default async function Page(props: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { lang, slugs } = docsRoute((await props.params).slug);
  const page = docsSource.getPage(slugs, lang);
  if (!page) notFound();

  const MDXContent = page.data.body;

  return (
    <DocsPage toc={page.data.toc} full={page.data.full}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      <DocsBody>
        <MDXContent components={{ ...defaultMdxComponents, Mermaid }} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateStaticParams() {
  return docsSource.generateParams().map(({ slug, lang }) => ({
    slug: docsUrl(slug, lang).split('/').slice(2),
  }));
}

export async function generateMetadata(props: {
  params: Promise<{ slug?: string[] }>;
}) {
  const { lang, slugs } = docsRoute((await props.params).slug);
  const page = docsSource.getPage(slugs, lang);
  if (!page) notFound();

  return {
    title: page.data.title,
    description: page.data.description,
    alternates: {
      languages: {
        en: docsSource.getPage(slugs, 'en')?.url,
        id: docsSource.getPage(slugs, 'id')?.url,
      },
    },
  };
}
