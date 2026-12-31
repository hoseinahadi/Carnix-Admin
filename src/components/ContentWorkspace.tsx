'use client';

import { ArticleContentManager } from './ArticleContentManager';
import { StaticPagesWorkspace } from './StaticPagesWorkspace';
import { FaqsWorkspace } from './FaqsWorkspace';
import { Reviews } from './SpecialSections';

type ContentSection = 'contents' | 'reviews' | 'site-pages' | 'faqs';

export function ContentWorkspace({ section }: { section: ContentSection }) {
  return <>
    {section === 'contents' ? <ArticleContentManager/> : section === 'reviews' ? <Reviews/> : section === 'site-pages' ? <StaticPagesWorkspace/> : <FaqsWorkspace/>}
  </>;
}
