import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Modal } from '../src/components/Modal';
import { SegmentedTabs } from '../src/components/SegmentedTabs';

const items = [
  { value: 'card', label: 'Your role' },
  { value: 'guide', label: 'How to play' }
] as const;

function renderTabs(value: 'card' | 'guide' = 'card') {
  return renderToStaticMarkup(
    React.createElement(SegmentedTabs<'card' | 'guide'>, {
      items,
      value,
      onChange: () => {},
      label: 'Role sheet sections',
      idPrefix: 'role'
    })
  );
}

describe('SegmentedTabs', () => {
  it('renders an accessible tablist with one tab per item', () => {
    const html = renderTabs('card');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Role sheet sections"');
    expect(html.match(/role="tab"/g)).toHaveLength(2);
    expect(html).toContain('id="role-tab-card"');
    expect(html).toContain('aria-controls="role-panel-card"');
    expect(html).toContain('id="role-tab-guide"');
    expect(html).toContain('aria-controls="role-panel-guide"');
  });

  it('marks the selected tab and keeps a roving tab stop', () => {
    const html = renderTabs('guide');
    expect(html).toMatch(/id="role-tab-card"[^>]*aria-selected="false"[^>]*tabindex="-1"/);
    expect(html).toMatch(/id="role-tab-guide"[^>]*aria-selected="true"[^>]*tabindex="0"/);
  });

  it('keeps both labels in the DOM so the tab width does not jump on selection', () => {
    const html = renderTabs('card');
    expect(html.match(/data-label=/g)).toHaveLength(2);
    expect(html).toContain('>Your role<');
    expect(html).toContain('>How to play<');
  });
});

describe('Modal', () => {
  it('renders nothing while closed', () => {
    const html = renderToStaticMarkup(
      React.createElement(Modal, { open: false, onClose: () => {}, title: 'Your role card' }, 'body')
    );
    expect(html).toBe('');
  });
});
