'use client';

import Link from 'next/link';
import { CircleHelp, FileText, MessageCircle, MessagesSquare, PanelsTopLeft } from 'lucide-react';
import { ArticleContentManager } from './ArticleContentManager';
import { StaticPagesWorkspace } from './StaticPagesWorkspace';
import { FaqsWorkspace } from './FaqsWorkspace';
import { Reviews } from './SpecialSections';

type ContentSection = 'contents' | 'reviews' | 'site-pages' | 'faqs';

export function ContentWorkspace({ section }: { section: ContentSection }) {
  return <>
    <nav className="content-workspace-nav" aria-label="محتوا و تعامل مشتری">
      <div><span><MessagesSquare/></span><section><b>محتوا و تعامل مشتری</b><small>انتشار محتوا و پاسخ‌گویی به بازخورد کاربران در یک فضا</small></section></div>
      <Link href="/admin/contents" className={section === 'contents' ? 'active' : ''} aria-current={section === 'contents' ? 'page' : undefined}><FileText/><span><b>مقاله‌ها و محتوا</b><small>ساخت، ویرایش و انتشار</small></span></Link>
      <Link href="/admin/reviews" className={section === 'reviews' ? 'active' : ''} aria-current={section === 'reviews' ? 'page' : undefined}><MessageCircle/><span><b>نظر و پرسش</b><small>بررسی بازخورد و پاسخ مشتری</small></span></Link>
      <Link href="/admin/site-pages" className={section === 'site-pages' ? 'active' : ''} aria-current={section === 'site-pages' ? 'page' : undefined}><PanelsTopLeft/><span><b>صفحه‌های ثابت</b><small>دربارهٔ ما، قوانین و حریم خصوصی</small></span></Link>
      <Link href="/admin/faqs" className={section === 'faqs' ? 'active' : ''} aria-current={section === 'faqs' ? 'page' : undefined}><CircleHelp/><span><b>پرسش‌های متداول</b><small>ویرایش پرسش‌های راهنمای فروشگاه</small></span></Link>
    </nav>
    {section === 'contents' ? <ArticleContentManager/> : section === 'reviews' ? <Reviews/> : section === 'site-pages' ? <StaticPagesWorkspace/> : <FaqsWorkspace/>}
  </>;
}
