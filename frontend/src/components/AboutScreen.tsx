import { useEffect, useState } from 'react';
import { AlertTriangle, Cloud, ShieldCheck } from 'lucide-react';
import { getChatInfo } from '../lib/chat';
import { uz } from '../i18n/uz';
import { Card, SectionTitle } from './ui';
import { Logo } from './Logo';
import { BackendSetting } from './BackendSetting';

export function AboutScreen() {
  // Say plainly when photos and questions can leave this computer.
  const [cloud, setCloud] = useState(false);
  useEffect(() => {
    let active = true;
    void getChatInfo().then((info) => active && setCloud(info.cloud));
    return () => {
      active = false;
    };
  }, []);
  const steps = [
    { title: uz.aboutStep1Title, text: uz.aboutStep1Text },
    { title: uz.aboutStep2Title, text: uz.aboutStep2Text },
    { title: uz.aboutStep3Title, text: uz.aboutStep3Text },
  ];

  return (
    <div className="space-y-4">
      {/* Same olive card as the home screen, so the app reads as one thing. */}
      <section className="flex items-center gap-4 rounded-[32px] bg-leaf-800 p-6 text-paper shadow-lift dark:bg-leaf-900">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-paper">
          <Logo className="h-11 w-11" />
        </span>
        <div className="min-w-0">
          <h1 className="text-[1.75rem] font-semibold leading-tight">{uz.appName}</h1>
          <p className="mt-1 text-base text-leaf-100">{uz.aboutSub}</p>
        </div>
      </section>

      <Card className="space-y-5">
        <SectionTitle>{uz.aboutTitle}</SectionTitle>
        {/* A line joins the numbered steps, so they read as one sequence. */}
        <ol className="relative space-y-6 before:absolute before:bottom-6 before:left-[21px] before:top-6 before:w-0.5 before:bg-leaf-200 dark:before:bg-leaf-500/30">
          {steps.map(({ title, text }, index) => (
            <li key={title} className="relative flex gap-4">
              <span className="font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-leaf-700 text-lg font-semibold text-paper dark:bg-leaf-300 dark:text-night-900">
                {index + 1}
              </span>
              <div className="min-w-0 pt-1">
                {/* The step titles already start with "1." etc.; drop that. */}
                <h3 className="text-base font-semibold text-ink-900 dark:text-white">
                  {title.replace(/^\d+\.\s*/, '')}
                </h3>
                <p className="mt-0.5 text-base leading-relaxed text-ink-600 dark:text-ink-300">
                  {text}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <Card className="flex gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-leaf-100 text-leaf-700 dark:bg-leaf-500/15 dark:text-leaf-300">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-ink-900 dark:text-white">
            {uz.aboutPrivacyTitle}
          </h3>
          <p className="mt-0.5 text-base leading-relaxed text-ink-600 dark:text-ink-300">
            {uz.aboutPrivacyText}
          </p>
        </div>
      </Card>

      {cloud && (
        <Card className="flex gap-3 border-tomato-200 dark:border-tomato-500/30">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-tomato-50 text-tomato-700 dark:bg-tomato-500/15 dark:text-tomato-200">
            <Cloud className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-ink-900 dark:text-white">{uz.aboutCloudTitle}</h3>
            <p className="mt-0.5 text-base leading-relaxed text-ink-600 dark:text-ink-300">
              {uz.aboutCloudText}
            </p>
          </div>
        </Card>
      )}

      <BackendSetting />

      <p className="flex gap-2.5 rounded-2xl bg-amber-50 p-4 text-base leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{uz.disclaimer}</span>
      </p>
    </div>
  );
}
