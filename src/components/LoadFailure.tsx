import { Component, type ReactNode } from 'react';
import { pick } from '../i18n';
import { BrandMark } from './ui';
import { storage } from '../storage';

/** Shown when a part of the app could not be downloaded, instead of an empty page. */
export class LoadFailure extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const lang = storage.getLang();
    return (
      <main className="kicked-screen status-screen">
        <section className="kicked-card status-card" role="alert">
          <BrandMark />
          <h1>{pick(lang, 'This page did not load', 'โหลดหน้านี้ไม่สำเร็จ')}</h1>
          <p className="muted">
            {pick(
              lang,
              'Check your connection and try again. Your seat in the game is safe.',
              'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง ที่นั่งของคุณในเกมยังอยู่'
            )}
          </p>
          <div className="status-actions">
            <button type="button" className="btn btn-primary btn-lg" onClick={() => window.location.reload()}>
              {pick(lang, 'Try again', 'ลองอีกครั้ง')}
            </button>
          </div>
        </section>
      </main>
    );
  }
}
