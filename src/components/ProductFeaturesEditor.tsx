'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, unwrapList } from '@/lib/api';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmProvider';
import styles from './FeatureValuesWorkspace.module.css';
import { AdminImage } from './AdminImage';
import { fetchProductImages, productImageList, resolveImageUrl } from '@/lib/productImages';

type Feature = { featureDefinitionId: number; name: string; dataType: string; unit?: string; isActive?: boolean };
type CategoryFeature = { featureId: number; isActive?: boolean };
type Option = { featureOptionId: number; featureId: number; name: string };
type Value = { featureValueId?: number; tempKey?: string; featureId: number; featureName?: string; dataType?: string; unit?: string; valueString: string; valueNumeric?: number | null; valueBoolean?: boolean | null; optionId?: number | null; optionName?: string; isActive: boolean };
const types: Record<string,string> = { text: "متن", number: "عدد", boolean: "منطقی", select: "انتخابی", multiselect: "چندانتخابی" };
const numberId = (value: unknown) => Number(value) || 0;
const hasStoredValue = (value: Value) => Boolean(value.valueString?.trim()) || value.valueNumeric != null || value.valueBoolean != null || numberId(value.optionId) > 0;
const unwrapRecord = (value: any) => {
  let current = value;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth += 1) {
    const next = current.data ?? current.Data ?? current.mainResults ?? current.MainResults;
    if (!next || typeof next !== 'object') break;
    current = next;
  }
  return current;
};

export function ProductFeaturesEditor({ productId, productLabel, onChangeProduct }: {
  productId: number;
  productLabel?: { productName: string; productCode: string };
  onChangeProduct?: () => void;
}) {
  const { show } = useToast();
  const { confirm } = useConfirm();
  const [brandName, setBrandName] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [context, setContext] = useState<{ category: string; active?: boolean }>();
  const [view, setView] = useState<'values' | 'category'>('values');
  const [editorOpen, setEditorOpen] = useState(false);
  const [definitions, setDefinitions] = useState<Feature[]>([]);
  const [categoryFeatureIds, setCategoryFeatureIds] = useState<number[] | null>(null);
  const [options, setOptions] = useState<Option[]>([]);
  const [values, setValues] = useState<Value[]>([]);
  const [featureId, setFeatureId] = useState(0);
  const [text, setText] = useState('');
  const [bool, setBool] = useState(false);
  const [optionId, setOptionId] = useState(0);
  const [selectedOptionIds, setSelectedOptionIds] = useState<number[]>([]);
  const [editingId, setEditingId] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [catalogWarning, setCatalogWarning] = useState('');
  const loadSequence = useRef(0);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true); setError('');
    try {
      const productResult = await api(`api/Product/${productId}`);
      if (sequence !== loadSequence.current) return;
      const product = unwrapRecord(productResult);
      setBrandName(String(product?.brandName ?? product?.BrandName ?? 'ثبت نشده'));
      const currentImage = resolveImageUrl(product?.mainImageUrl ?? product?.imageUrl ?? productImageList(product ?? {})[0]?.imageUrl);
      setImageUrl(currentImage);
      if (!currentImage) {
        void fetchProductImages(productId).then(images => {
          if (sequence === loadSequence.current) setImageUrl(resolveImageUrl(images[0]?.imageUrl));
        }).catch(() => {});
      }
      setContext({
        category: [product?.parentCategoryName, product?.categoryName].filter(Boolean).join(' / '),
        active: product?.isActive,
      });
      const categoryId = numberId(product?.categoryId ?? product?.CategoryId);
      const [definitionsResult, optionsResult, valuesResult, categoryFeaturesResult] = await Promise.allSettled([
        api('api/FeatureDefinition'),
        api('api/FeatureOption'),
        api(`api/FeatureValue/product/${productId}`),
        categoryId ? api(`api/CategoryFeature/for-category/${categoryId}`) : Promise.resolve(null),
      ]);
      if (sequence !== loadSequence.current) return;
      const catalogIssues: string[] = [];
      if (definitionsResult.status === 'fulfilled') setDefinitions(unwrapList(definitionsResult.value));
      else { setDefinitions([]); catalogIssues.push('تعریف ویژگی‌ها'); }
      if (optionsResult.status === 'fulfilled') setOptions(unwrapList(optionsResult.value));
      else { setOptions([]); catalogIssues.push('گزینه‌های ویژگی'); }
      if (categoryFeaturesResult.status === 'fulfilled' && categoryId) {
        setCategoryFeatureIds(unwrapList(categoryFeaturesResult.value)
          .filter((link: CategoryFeature) => link.isActive !== false)
          .map((link: CategoryFeature) => numberId(link.featureId))
          .filter(Boolean));
      } else {
        setCategoryFeatureIds(null);
        if (!categoryId) catalogIssues.push('دسته‌بندی محصول');
        else catalogIssues.push('ویژگی‌های متصل به دسته');
      }
      setCatalogWarning(catalogIssues.length ? `بارگذاری ${catalogIssues.join(' و ')} با مشکل روبه‌رو شد؛ مقادیر ثبت‌شده همچنان نمایش داده می‌شوند.` : '');
      if (valuesResult.status === 'rejected') throw valuesResult.reason;
      setValues(unwrapList(valuesResult.value));
    } catch (cause) {
      if (sequence === loadSequence.current) setError(cause instanceof Error ? cause.message : 'دریافت ویژگی‌ها ناموفق بود.');
    } finally { if (sequence === loadSequence.current) setLoading(false); }
  }, [productId]);
  useEffect(() => {
    setValues([]); setDefinitions([]); setOptions([]); setBrandName(''); setImageUrl(''); setCatalogWarning('');
    setFeatureId(0); setText(''); setBool(false); setOptionId(0); setSelectedOptionIds([]); setEditingId(0);
    void load();
    return () => { loadSequence.current++; };
  }, [load]);

  const selected = definitions.find((definition) => numberId(definition.featureDefinitionId) === featureId);
  const availableDefinitions = definitions.filter((definition) => definition.name.trim() !== 'برند' || numberId(definition.featureDefinitionId) === featureId);
  const kind = String(selected?.dataType ?? 'Text').toLowerCase();
  const choices = useMemo(() => options.filter((option) => numberId(option.featureId) === featureId), [options, featureId]);
  const reset = () => { setFeatureId(0); setText(''); setBool(false); setOptionId(0); setSelectedOptionIds([]); setEditingId(0); };
  const beginEdit = (value: Value) => {
    setView('values');
    setEditorOpen(true);
    const definition = definitions.find((item) => numberId(item.featureDefinitionId) === numberId(value.featureId));
    const multi = String(definition?.dataType).toLowerCase() === 'multiselect';
    setEditingId(multi ? 0 : numberId(value.featureValueId));
    setFeatureId(numberId(value.featureId));
    setSelectedOptionIds(multi ? values.filter((item) => numberId(item.featureId) === numberId(value.featureId)).map((item) => numberId(item.optionId)).filter(Boolean) : []);
    setText(value.valueNumeric != null ? String(value.valueNumeric) : value.valueString ?? '');
    setBool(!!value.valueBoolean);
    setOptionId(numberId(value.optionId));
  };
  const save = async () => {
    if (busy || loading || error) return;
    if (!selected) { show('ابتدا ویژگی را انتخاب کنید.', 'error'); return; }
    if (kind === 'number' && (text.trim() === '' || !Number.isFinite(Number(text)))) { show('مقدار عددی معتبر وارد کنید.', 'error'); return; }
    if (kind === 'select' && !optionId) { show('یک گزینه انتخاب کنید.', 'error'); return; }
    if (kind === 'multiselect' && !selectedOptionIds.length) { show('دست‌کم یک گزینه انتخاب کنید.', 'error'); return; }
    if (!['number', 'boolean', 'select', 'multiselect'].includes(kind) && !text.trim()) { show('مقدار ویژگی را وارد کنید.', 'error'); return; }
    const pickedOption = choices.find((option) => numberId(option.featureOptionId) === optionId);
    const payload = {
      valueString: kind === 'text' ? text.trim() : '',
      valueNumeric: kind === 'number' ? Number(text) : null,
      valueBoolean: kind === 'boolean' ? bool : null,
      optionId: kind === 'select' || kind === 'multiselect' ? optionId : null,
    };
    setBusy(true);
    try {
      if (kind === 'multiselect') {
        const existing = values.filter((item) => numberId(item.featureId) === featureId);
        const keep = new Set(selectedOptionIds);
        const previous = new Set(existing.map((item) => numberId(item.optionId)));
        for (const item of existing.filter((entry) => !keep.has(numberId(entry.optionId)))) {
          await api(`api/FeatureValue/${item.featureValueId}`, { method: 'DELETE' });
        }
        for (const id of selectedOptionIds.filter((entry) => !previous.has(entry))) {
          await api('api/FeatureValue', { method: 'POST', body: { productId, featureId, optionId: id, valueString: '' } });
        }
      } else if (editingId) {
        await api(`api/FeatureValue/${editingId}`, { method: 'PUT', body: { ...payload, featureValueId: editingId, productId, featureId, isActive: true } });
      } else {
        await api('api/FeatureValue', { method: 'POST', body: { ...payload, productId, featureId } });
      }
      if (kind === 'multiselect') {
        const existingIds = new Set(values.filter((item) => numberId(item.featureId) === featureId).map((item) => numberId(item.optionId)));
        const added = selectedOptionIds.filter((id) => !existingIds.has(id)).map((id) => {
          const option = choices.find((item) => numberId(item.featureOptionId) === id);
          return { ...payload, featureId, featureName: selected.name, optionId: id, optionName: option?.name, valueString: '', isActive: true, tempKey: `new-${id}-${Date.now()}` };
        });
        const kept = values.filter((item) => numberId(item.featureId) === featureId && selectedOptionIds.includes(numberId(item.optionId)));
        setValues((current) => [...current.filter((item) => numberId(item.featureId) !== featureId), ...kept, ...added]);
      } else if (editingId) {
        setValues((current) => current.map((item) => numberId(item.featureValueId) === editingId ? { ...item, ...payload, featureName: selected.name, optionName: pickedOption?.name } : item));
      } else {
        setValues((current) => [...current, { ...payload, featureId, featureName: selected.name, optionName: pickedOption?.name, isActive: true, tempKey: `new-${featureId}-${Date.now()}` }]);
      }
      show(editingId || kind === 'multiselect' ? 'مقدار ویژگی ذخیره شد.' : 'ویژگی به محصول اضافه شد.');
      reset(); setEditorOpen(false); await load();
    } catch (cause) {
      show(kind === 'multiselect' ? 'بخشی از تغییر گزینه‌ها ممکن است ثبت شده باشد. فهرست را دوباره بررسی کنید.' : cause instanceof Error ? cause.message : 'ثبت ویژگی ناموفق بود.', 'error');
      if (kind === 'multiselect') await load();
    }
    finally { setBusy(false); }
  };
  const remove = async (value: Value) => {
    if (busy || loading || error || !value.featureValueId) return;
    if (!(await confirm({ title: 'حذف ویژگی محصول', message: `ویژگی «${value.featureName ?? value.featureId}» حذف شود؟`, confirmLabel: 'حذف ویژگی', danger: true }))) return;
    setBusy(true);
    try { await api(`api/FeatureValue/${value.featureValueId}`, { method: 'DELETE' }); show('ویژگی حذف شد.'); if (editingId === value.featureValueId) reset(); await load(); }
    catch (cause) { show(cause instanceof Error ? cause.message : 'حذف ویژگی ناموفق بود.', 'error'); }
    finally { setBusy(false); }
  };
  const clearValue = async (value: Value) => {
    if (busy || loading || error || !value.featureValueId || !hasStoredValue(value)) return;
    if (!(await confirm({ title: 'پاک کردن مقدار ویژگی', message: `مقدار «${value.featureName ?? value.featureId}» پاک شود؟ خود ویژگی به این محصول متصل می‌ماند.`, confirmLabel: 'پاک کردن مقدار' }))) return;
    setBusy(true);
    try {
      await api(`api/FeatureValue/${value.featureValueId}/clear-value`, { method: 'PATCH' });
      if (editingId === value.featureValueId) reset();
      show('مقدار پاک شد؛ ویژگی روی محصول باقی ماند.');
      await load();
    } catch (cause) { show(cause instanceof Error ? cause.message : 'پاک‌کردن مقدار ناموفق بود.', 'error'); }
    finally { setBusy(false); }
  };

  const categoryDefinitions = availableDefinitions.filter(item => categoryFeatureIds?.includes(item.featureDefinitionId));
  return <>
    {productLabel && <div className={'card ' + styles.product}>
      <header>
        <div className={styles.productIdentity}>
          <AdminImage className={styles.productImage} src={imageUrl} alt={`تصویر ${productLabel.productName}`} loading="eager" />
          <div className={styles.productCopy}>
            <h2>{productLabel.productName}</h2>
            <div className={styles.metadata}>
              {productLabel.productCode && <bdi>{productLabel.productCode}</bdi>}
              {brandName && <span>{brandName}</span>}
              {context?.category && <span>{context.category}</span>}
              {typeof context?.active === 'boolean' && <span data-active={context.active}>{context.active ? 'فعال' : 'غیرفعال'}</span>}
            </div>
          </div>
        </div>
        <button type="button" className="ghost" disabled={busy} onClick={onChangeProduct}>تغییر قطعه</button>
      </header>
    </div>}
    <section className={productLabel ? 'card product-features ' + styles.panel : 'product-features form-section'} aria-label="ویژگی‌های محصول">
    {productLabel ? <div className={styles.tabs} role="group" aria-label="نمای مشخصات قطعه">
      <button type="button" aria-pressed={view === 'values'} onClick={() => setView('values')}>مقادیر محصول</button>
      <button type="button" aria-pressed={view === 'category'} onClick={() => setView('category')}>ویژگی‌های دسته</button>
    </div> :
    <div className="form-section-heading"><div><b>ویژگی‌های محصول</b><span>مقدار هر ویژگی را جداگانه ذخیره کنید.</span></div><button type="button" className="ghost" onClick={() => void load()} disabled={loading || busy} aria-label="بازخوانی ویژگی‌ها"><RefreshCw size={15} /></button></div>}
    {error && <div className="feature-error">{error}<button type="button" onClick={() => void load()}>تلاش دوباره</button></div>}
    {catalogWarning && <div className="feature-warning" role="status">{catalogWarning}</div>}
    {loading ? <p className="feature-muted">در حال دریافت ویژگی‌ها...</p> : !error && (view === 'category' ? <>
      <div className={styles.sectionHeader}><h3>ویژگی‌های متصل به دسته</h3></div>
      {categoryDefinitions.length ? <table className={styles.table} aria-label="ویژگی‌های متصل به دسته">
        <thead><tr><th>ویژگی</th><th>نوع</th><th>مقدار محصول</th><th><span className={styles.srOnly}>عملیات</span></th></tr></thead>
        <tbody>{categoryDefinitions.map(feature => {
          const stored = values.find(value => value.featureId === feature.featureDefinitionId);
          return <tr key={feature.featureDefinitionId}>
            <td>{feature.name}</td><td>{types[feature.dataType.toLowerCase()] ?? feature.dataType}</td>
            <td>{stored && hasStoredValue(stored) ? 'ثبت شده' : stored ? 'مقدار پاک شده' : 'ثبت نشده'}</td>
            <td><button type="button" className="ghost" disabled={busy || (stored ? !stored.featureValueId : feature.isActive === false)} onClick={() => {
              if (stored) { beginEdit(stored); return; }
              reset(); setFeatureId(feature.featureDefinitionId); setEditorOpen(true); setView('values');
            }}>{stored ? 'ویرایش مقدار' : 'افزودن مقدار'}</button></td>
          </tr>;
        })}</tbody>
      </table> : <p className="feature-muted">{categoryFeatureIds ? 'ویژگی فعالی برای این دسته ثبت نشده است.' : 'دریافت ویژگی‌های دسته در دسترس نیست.'}</p>}
    </> : <>
      {productLabel ? <>
        <div className={styles.sectionHeader}><h3>مشخصات ثبت‌شده</h3>
          <button type="button" className="primary" disabled={busy} onClick={() => { reset(); setEditorOpen(true); }}><Plus size={16} /> افزودن ویژگی</button>
        </div>
        {values.length ? <table className={styles.table} aria-label="مشخصات ثبت‌شده">
          <thead><tr><th>ویژگی</th><th>مقدار</th><th>نوع</th><th>نتیجه</th><th><span className={styles.srOnly}>عملیات</span></th></tr></thead>
          <tbody>{values.map((value, index) => {
            const definition = definitions.find(item => item.featureDefinitionId === value.featureId);
            const name = value.featureName ?? definition?.name ?? ('ویژگی ' + value.featureId);
            const type = String(value.dataType ?? definition?.dataType ?? '').toLowerCase();
            const unit = value.unit ?? definition?.unit;
            const displayValue = hasStoredValue(value) ? value.optionName ?? (value.valueBoolean != null ? (value.valueBoolean ? 'بله' : 'خیر')
              : value.valueNumeric != null ? [value.valueNumeric.toLocaleString('fa-IR'), unit === '-' ? '' : unit].filter(Boolean).join(' ') : value.valueString) : 'مقدار پاک شده';
            return <tr key={value.featureValueId ?? value.tempKey ?? index}>
              <td><small className={styles.fieldLabel}>ویژگی</small><strong>{name}</strong></td>
              <td><small className={styles.fieldLabel}>مقدار</small>{displayValue || '—'}</td>
              <td><small className={styles.fieldLabel}>نوع</small>{types[type] ?? (type || '—')}</td>
              <td><small className={styles.fieldLabel}>نتیجه</small><span className={value.isActive === false ? undefined : styles.saved}>{value.isActive === false ? 'غیرفعال' : 'ذخیره شد'}</span></td>
              <td><div className={styles.actions}><button type="button" className="ghost" disabled={busy || !value.featureValueId} onClick={() => beginEdit(value)}>ویرایش</button>
                <button type="button" className="ghost" disabled={busy || !value.featureValueId || !hasStoredValue(value)} onClick={() => void clearValue(value)}>پاک کردن مقدار</button>
                <button type="button" className="ghost" disabled={busy || !value.featureValueId} onClick={() => void remove(value)} aria-label={'حذف ' + name}><Trash2 size={15} /></button></div></td>
            </tr>;
          })}</tbody>
        </table> : <p className="feature-muted">هنوز ویژگی‌ای برای این محصول ثبت نشده است.</p>}
      </> : <>
      <div className="feature-value-row"><div><strong>برند</strong><span>{brandName || 'ثبت نشده'}</span></div><small>از بخش اطلاعات محصول ویرایش می‌شود.</small></div>
      <div className="feature-value-list">{values.length ? values.map((value, index) => <div className="feature-value-row" key={value.featureValueId ?? value.tempKey ?? index}><div><strong>{value.featureName ?? definitions.find((item) => item.featureDefinitionId === value.featureId)?.name ?? `ویژگی ${value.featureId}`}</strong><span>{hasStoredValue(value) ? value.optionName ?? (value.valueBoolean != null ? (value.valueBoolean ? 'بله' : 'خیر') : value.valueNumeric ?? value.valueString) : 'مقدار پاک شده'}</span></div><button type="button" onClick={() => beginEdit(value)} disabled={busy || !value.featureValueId}>ویرایش</button><button type="button" onClick={() => void clearValue(value)} disabled={busy || !value.featureValueId || !hasStoredValue(value)}>پاک کردن مقدار</button><button type="button" className="danger-link" onClick={() => void remove(value)} disabled={busy || !value.featureValueId} aria-label="حذف ویژگی"><Trash2 size={15} /></button></div>) : <p className="feature-muted">هنوز ویژگی‌ای برای این محصول ثبت نشده است.</p>}</div>
      </>}
      {(!productLabel || editorOpen) && <>
      <div className="feature-editor-grid"><label><span>ویژگی دسته یا محصول</span><select value={featureId || ''} disabled={!!editingId || availableDefinitions.length === 0} onChange={(event) => { setFeatureId(Number(event.target.value)); setText(''); setOptionId(0); setSelectedOptionIds([]); }}><option value="">انتخاب ویژگی</option>{availableDefinitions.filter((item) => item.isActive !== false || item.featureDefinitionId === featureId).map((item) => <option key={item.featureDefinitionId} value={item.featureDefinitionId}>{item.name}{categoryFeatureIds?.includes(numberId(item.featureDefinitionId)) ? ' — ویژگی دسته' : ' — ویژگی محصول'}{item.unit ? ` (${item.unit})` : ''}</option>)}</select>{categoryFeatureIds !== null && availableDefinitions.length === 0 && <small>برای دسته این محصول هنوز ویژگی‌ای متصل نشده است. ابتدا از بخش «ویژگی‌های دسته» ویژگی اضافه کنید.</small>}</label>
        {selected && (kind === 'multiselect' ? <fieldset className="feature-multi-options"><legend>گزینه‌ها</legend>{choices.map((option) => <label key={option.featureOptionId}><input type="checkbox" checked={selectedOptionIds.includes(numberId(option.featureOptionId))} onChange={(event) => setSelectedOptionIds((current) => event.target.checked ? [...current, numberId(option.featureOptionId)] : current.filter((id) => id !== numberId(option.featureOptionId)))} /><span>{option.name}</span></label>)}{!choices.length && <span>برای این ویژگی هنوز گزینه‌ای تعریف نشده است.</span>}</fieldset> : kind === 'select' ? <label><span>گزینه</span><select value={optionId || ''} onChange={(event) => setOptionId(Number(event.target.value))}><option value="">انتخاب گزینه</option>{choices.map((option) => <option key={option.featureOptionId} value={option.featureOptionId}>{option.name}</option>)}</select></label> : kind === 'boolean' ? <label className="feature-boolean"><input type="checkbox" checked={bool} onChange={(event) => setBool(event.target.checked)} /><span>بله / فعال</span></label> : <label><span>مقدار {kind === 'number' ? 'عددی' : 'متنی'}</span><input type={kind === 'number' ? 'number' : 'text'} step={kind === 'number' ? 'any' : undefined} value={text} onChange={(event) => setText(event.target.value)} /></label>)}
      </div><div className="feature-editor-actions">{(productLabel || editingId > 0) && <button type="button" className="ghost" disabled={busy} onClick={() => { reset(); setEditorOpen(false); }}>انصراف</button>}<button type="button" className="primary" disabled={busy || !featureId} onClick={() => void save()}><Plus size={15} /> {busy ? 'در حال ذخیره...' : (editingId || productLabel) ? 'ذخیره مقدار' : 'افزودن ویژگی'}</button></div>
      </>}
    </>)}
  </section>
  </>;
}
// Test
