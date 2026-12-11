'use client';
import React from 'react';
import { openCookieSettings } from '@/lib/cookieConsent';
import { SAMPLE_DATA_NOTICE } from '@/lib/sampleDataNotice';
import { NavLink } from './NavLink';

// The light mark: the footer is navy in both themes, so it needs no white plate behind it (QA 2026-10-13).
const philviewLogo = '/philview-logo-light.png';

interface PublicFooterProps {
  onNavigate: (page: string) => void;
  hrefFor: (page: string) => string;
}

const FOOTER_LINK_CLASS = 'block w-fit py-0.5 text-left text-sm text-white/70 transition-colors hover:text-secondary';

export function PublicFooter({ onNavigate, hrefFor }: PublicFooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="bg-surface-deep text-white/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <img loading="lazy" decoding="async" width={649} height={218} src={philviewLogo} alt="PhilView" className="h-12 w-auto" />
          <p className="text-sm text-white/70">
            Philstar Marketing Development Inc. | Building Better Lives
          </p>
        </div>
        <div className="space-y-3">
          <h2 className="text-sm uppercase tracking-[0.2em] text-white">Quick Links</h2>
          <NavLink href={hrefFor('home')} onNavigate={() => onNavigate('home')} className={FOOTER_LINK_CLASS}>
            Home
          </NavLink>
          {/* The catalogue had no footer link on any public page -- the one destination a visitor
              is most likely to want. Labelled for both halves of what PMDI sells. */}
          <NavLink href={hrefFor('properties')} onNavigate={() => onNavigate('properties')} className={FOOTER_LINK_CLASS}>
            Properties &amp; Lots
          </NavLink>
          <NavLink href={hrefFor('features')} onNavigate={() => onNavigate('features')} className={FOOTER_LINK_CLASS}>
            Features
          </NavLink>
          <NavLink href={hrefFor('our-story')} onNavigate={() => onNavigate('our-story')} className={FOOTER_LINK_CLASS}>
            Our Story
          </NavLink>
          <NavLink href={hrefFor('featured-projects')} onNavigate={() => onNavigate('featured-projects')} className={FOOTER_LINK_CLASS}>
            Featured Projects
          </NavLink>
          <NavLink href={hrefFor('contact')} onNavigate={() => onNavigate('contact')} className={FOOTER_LINK_CLASS}>
            Contact Us
          </NavLink>
        </div>
        <div className="space-y-3">
          <h2 className="text-sm uppercase tracking-[0.2em] text-white">Resources</h2>
          <NavLink href={hrefFor('buyers-guide')} onNavigate={() => onNavigate('buyers-guide')} className={FOOTER_LINK_CLASS}>
            Buyer&apos;s Guide
          </NavLink>
          <NavLink href={hrefFor('faqs')} onNavigate={() => onNavigate('faqs')} className={FOOTER_LINK_CLASS}>
            FAQs
          </NavLink>
        </div>
        <div className="space-y-3">
          <h2 className="text-sm uppercase tracking-[0.2em] text-white">Legal</h2>
          <NavLink href={hrefFor('terms')} onNavigate={() => onNavigate('terms')} className={FOOTER_LINK_CLASS}>
            Terms and Conditions
          </NavLink>
          <NavLink href={hrefFor('privacy')} onNavigate={() => onNavigate('privacy')} className={FOOTER_LINK_CLASS}>
            Privacy Policy
          </NavLink>
          <NavLink href={hrefFor('cookies')} onNavigate={() => onNavigate('cookies')} className={FOOTER_LINK_CLASS}>
            Cookie Policy
          </NavLink>
          <button type="button" className={FOOTER_LINK_CLASS} onClick={openCookieSettings}>
            Cookie settings
          </button>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-6 text-center text-xs text-white/50">
        {/* The listings carry sample data (src/lib/sampleDataNotice.ts). white/70, not /50: this is
            a statement a visitor has to be able to read, not a copyright line. */}
        <p className="mx-auto mb-3 max-w-3xl text-white/70">{SAMPLE_DATA_NOTICE}</p>
        © {currentYear} Philstar Marketing &amp; Development Inc.
      </div>
    </footer>
  );
}
