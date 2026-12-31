"use client";

import { FormEvent, useEffect, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { api } from '@/lib/api';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import styles from './login.module.css';

type RecoveryStep = 'login' | 'recovery' | 'done';

const toEnglishDigits = (value: string) => value.replace(/[۰-۹٠-٩]/g, digit =>
  String(digit.charCodeAt(0) >= 0x6f0 && digit.charCodeAt(0) <= 0x6f9
    ? digit.charCodeAt(0) - 0x6f0
    : digit.charCodeAt(0) - 0x660),
);

export default function Login() {
  const router = useRouter();
  const { login, user, loading } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [step, setStep] = useState<RecoveryStep>('login');
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) router.replace('/admin/dashboard');
  }, [user, router]);

  const submitLogin = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(username, password);
    } catch (cause: any) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = async () => {
    setError('');
    if (!/^09\d{9}$/.test(phoneNumber.trim())) {
      setError('شماره موبایل را با ۰۹ و در ۱۱ رقم وارد کنید.');
      return;
    }
    setBusy(true);
    try {
      await api('api/Auth/send-otp', {
        method: 'POST',
        body: { phoneNumber: phoneNumber.trim(), purpose: 'recovery' },
      });
      setOtpSent(true);
    } catch (cause: any) {
      setError(cause.message || 'ارسال کد تایید انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    if (!/^09\d{9}$/.test(phoneNumber.trim())) {
      setError('شماره موبایل را با ۰۹ و در ۱۱ رقم وارد کنید.');
      return;
    }
    if (!otpSent) {
      setError('ابتدا کد پیامک‌شده را دریافت کنید.');
      return;
    }
    if (code.length !== 6) {
      setError('کد تأیید پیامک‌شده را کامل وارد کنید.');
      return;
    }
    if (newPassword.length < 6) {
      setError('رمز جدید باید حداقل ۶ کاراکتر باشد.');
      return;
    }
    if (newPassword !== passwordConfirmation) {
      setError('تکرار رمز جدید با رمز واردشده مطابقت ندارد.');
      return;
    }

    setBusy(true);
    try {
      await api('api/Auth/reset-password-with-otp', {
        method: 'POST',
        body: {
          phoneNumber: phoneNumber.trim(),
          code: code.trim(),
          newPassword,
          confirmNewPassword: passwordConfirmation,
        },
      });
      setPassword('');
      setNewPassword('');
      setPasswordConfirmation('');
      setCode('');
      setOtpSent(false);
      setStep('done');
    } catch (cause: any) {
      setError(cause.message || 'بازنشانی رمز انجام نشد.');
    } finally {
      setBusy(false);
    }
  };

  const backToLogin = () => {
    setError('');
    setPhoneNumber('');
    setCode('');
    setNewPassword('');
    setPasswordConfirmation('');
    setOtpSent(false);
    setStep('login');
  };

  const submitForm = (event: FormEvent) => {
    if (step === 'login') return submitLogin(event);
    if (step === 'recovery') return submitReset(event);
    event.preventDefault();
  };

  return (
    <main className={styles.page}>
        <form onSubmit={submitForm} className={`${styles.card} ${step === 'recovery' ? styles.recoveryCard : ''}`}>
          {step === 'login' && <div className={styles.brand}>
            <span className={styles.mark}><img src="/carnix-login-mark.png" alt="" width={20} height={20} /></span>
            <strong lang="en" dir="ltr">Carnix</strong>
          </div>}
          {step === 'login' && <>
            <h1>ورود به پنل مدیریت</h1>
            <label>
              <span>نام کاربری</span>
              <input autoComplete="username" placeholder="نام کاربری خود را بنویسید" value={username} onChange={event => setUsername(event.target.value)} required />
            </label>
            <label>
              <span>رمز عبور</span>
              <div className={styles.password}><input aria-label="رمز عبور" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="••••••••" value={password} onChange={event => setPassword(event.target.value)} required /><button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
            </label>
            <div className={styles.session}>
              <span>ورود تا ۷ روز معتبر است</span>
              <button className={styles.link} type="button" onClick={() => { setError(''); setStep('recovery'); }}>بازیابی رمز</button>
            </div>
            {error && <div className="login-error" role="alert">{error}</div>}
            <button className={styles.primary} disabled={busy || loading}>
              {busy ? 'در حال ورود…' : 'ورود'}
            </button>
          </>}

          {step === 'recovery' && <>
            <h1>بازیابی رمز عبور</h1>
            <div className={styles.phoneField}>
              <div className={styles.fieldHeading}>
                <label htmlFor="recovery-phone">شماره موبایل</label>
                <button className={styles.inlineAction} type="button" disabled={busy || !/^09\d{9}$/.test(phoneNumber.trim()) || otpSent} onClick={requestOtp}>
                  {busy ? 'در حال ارسال…' : otpSent ? 'کد ارسال شد' : 'ارسال کد پیامک'}
                </button>
              </div>
              <input id="recovery-phone" type="text" inputMode="tel" autoComplete="tel" dir="ltr" maxLength={11} value={phoneNumber} onChange={event => { setOtpSent(false); setCode(''); setPhoneNumber(toEnglishDigits(event.target.value).replace(/\D/g, '').slice(0, 11)); }} placeholder="۰۹۱۲••••۳۴۲۱" required />
            </div>
            <label>
              <span>کد پیامک</span>
              <input type="text" inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} value={code} onChange={event => { setCode(toEnglishDigits(event.target.value).replace(/\D/g, '').slice(0, 6)); setError(''); }} required />
            </label>
            <label>
              <span>رمز جدید</span>
              <input type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={event => setNewPassword(event.target.value)} required />
            </label>
            <label>
              <span>تکرار رمز جدید</span>
              <input type="password" autoComplete="new-password" minLength={6} value={passwordConfirmation} onChange={event => setPasswordConfirmation(event.target.value)} required />
            </label>
            {error && <div className="login-error" role="alert">{error}</div>}
            <div className={styles.recoveryActions}>
              <button className={styles.link} type="button" disabled={busy} onClick={backToLogin}>انصراف</button>
              <button className={styles.primary} disabled={busy || !otpSent || code.length !== 6}>
                {busy ? 'در حال ذخیره رمز…' : 'ثبت رمز جدید'}
              </button>
            </div>
          </>}

          {step === 'done' && <>
            <div>
              <span className="eyebrow">انجام شد</span>
              <h2>رمز عبور تغییر کرد</h2>
              <p>اکنون می‌توانید با رمز جدید وارد پنل مدیریت شوید.</p>
            </div>
            <button className={styles.primary} type="button" onClick={backToLogin}>بازگشت به ورود</button>
          </>}

        </form>
    </main>
  );
}
