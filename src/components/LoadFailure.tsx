import { Component, type ReactNode } from 'react';
import type { Language } from '../api';
import { pick } from '../i18n';
import { storage } from '../storage';
import { StatusAction, StatusPanel } from './StatusPanel';

/** Shown when a part of the app could not be downloaded, instead of an empty page. */
export class LoadFailure extends Component<{ children: ReactNode }, { failed: boolean; lang: Language }> {
  state = { failed: false, lang: storage.getLang() };

  static getDerivedStateFromError() {
    // The language may have changed since the app was opened.
    return { failed: true, lang: storage.getLang() };
  }

  componentDidMount() {
    window.addEventListener('online', this.retry);
  }

  componentWillUnmount() {
    window.removeEventListener('online', this.retry);
  }

  /** The connection is back, so nobody has to press anything. */
  private retry = (): void => {
    if (this.state.failed) window.location.reload();
  };

  private setLang = (lang: Language): void => {
    storage.setLang(lang);
    this.setState({ lang });
  };

  render() {
    const { failed, lang } = this.state;
    if (!failed) return this.props.children;
    return (
      <StatusPanel
        lang={lang}
        setLang={this.setLang}
        icon="undo"
        title={pick(lang, 'This page did not load', 'โหลดหน้านี้ไม่สำเร็จ')}
        actions={<StatusAction onClick={() => window.location.reload()}>{pick(lang, 'Try again', 'ลองอีกครั้ง')}</StatusAction>}
      >
        {pick(
          lang,
          'Check your connection and try again. Your seat in the game waits a few minutes for you.',
          'ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง ที่นั่งของคุณในเกมจะรอคุณสักครู่'
        )}
      </StatusPanel>
    );
  }
}
