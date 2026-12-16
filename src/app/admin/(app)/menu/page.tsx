import { requireOwner } from '@/lib/auth'
import Link from 'next/link'
import { getMenu } from '@/lib/data'
import { rm } from '@/lib/money'
import { moveMenuAction, saveMenuAction } from '../../actions'
import { AdminButton, AdminForm } from '../ui'

export const metadata = { title: 'Menu' }

export default async function MenuAdmin({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  await requireOwner()
  const sp = await searchParams
  const menu = await getMenu(true)
  const editing = sp.edit === 'new' ? null : menu.find((m) => m.id === sp.edit)
  const cats = [...new Set(menu.map((m) => m.category))]

  if (sp.edit) {
    const m = editing
    return (
      <main className="admin-screen stack g4">
        <h1 className="t-title">{m ? 'Edit item' : 'New item'}</h1>
        <AdminForm action={saveMenuAction} reset={false}>
          {m && <input type="hidden" name="id" value={m.id} />}
          <div className="field"><label htmlFor="name">Name</label><input id="name" name="name" className="input" defaultValue={m?.name} required /></div>
          <div className="field"><label htmlFor="description">Description</label><textarea id="description" name="description" className="textarea" rows={2} defaultValue={m?.description ?? ''} /></div>
          <div className="row g3">
            <div className="field grow"><label htmlFor="category">Category</label><input id="category" name="category" className="input" list="cats" defaultValue={m?.category ?? cats[0]} required /></div>
            <div className="field" style={{ width: 120 }}><label htmlFor="price">Price (RM)</label><input id="price" name="price" className="input num" inputMode="decimal" defaultValue={m ? (m.priceCents / 100).toFixed(2) : ''} required /></div>
          </div>
          <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
          <div className="field"><label htmlFor="imageUrl">Photo URL (AVIF or WebP, under 60 KB)</label><input id="imageUrl" name="imageUrl" className="input" type="url" defaultValue={m?.imageUrl ?? ''} /></div>
          <div className="field">
            <span className="label">Who can order it</span>
            <div className="chips">
              {(['table', 'group', 'catering'] as const).map((t) => (
                <label key={t} className="chip" style={{ textTransform: 'capitalize' }}>
                  <input type="checkbox" name="bookingTypes" value={t} defaultChecked={m ? m.bookingTypes.includes(t) : t !== 'catering'} style={{ accentColor: 'var(--accent)' }} /> {t}
                </label>
              ))}
            </div>
          </div>
          <div className="row g3">
            <div className="field grow"><label htmlFor="leadDays">Days&rsquo; notice</label><input id="leadDays" name="leadDays" type="number" min={0} className="input num" defaultValue={m?.leadDays ?? 0} /></div>
            <div className="field grow"><label htmlFor="sort">Order</label><input id="sort" name="sort" type="number" className="input num" defaultValue={m?.sort ?? 100} /></div>
          </div>
          <label className="check"><input type="checkbox" name="prepaid" defaultChecked={m?.prepaid} /><span className="stack"><span className="t-body">Paid online (whole cakes)</span><span className="t-caption subtle">Only the host can order it, through HitPay.</span></span></label>
          <label className="check"><input type="checkbox" name="hidden" defaultChecked={m?.hidden} /><span className="t-body">Hidden from guests</span></label>
          <button className="btn btn-primary btn-block">Save</button>
          <Link href="/admin/menu" className="btn btn-ghost btn-block">Back</Link>
        </AdminForm>
      </main>
    )
  }

  return (
    <main className="admin-screen stack g4">
      <header className="row between">
        <h1 className="t-title">Menu</h1>
        <Link href="/admin/menu?edit=new" className="btn btn-sm btn-primary">Add item</Link>
      </header>
      {cats.map((c) => (
        <section key={c} className="stack g2">
          <h2 className="t-label upper subtle">{c}</h2>
          <div className="card list">
            {menu.filter((m) => m.category === c).map((m, i, arr) => (
              <div key={m.id} className="list-row">
                <Link href={`/admin/menu?edit=${m.id}`} className="grow stack" style={{ textDecoration: 'none' }}>
                  <span className={`t-body t-medium ${m.hidden ? 'subtle' : ''}`}>{m.name}{m.hidden ? ' (hidden)' : ''}</span>
                  <span className="t-caption subtle num">{rm(m.priceCents)} · {m.bookingTypes.join(', ')}{m.prepaid ? ' · paid online' : ''}{m.leadDays ? ` · ${m.leadDays}d notice` : ''}</span>
                </Link>
                <span className="row">
                  {i > 0 && <AdminButton action={moveMenuAction.bind(null, m.id, -1)} className="icon-btn">↑</AdminButton>}
                  {i < arr.length - 1 && <AdminButton action={moveMenuAction.bind(null, m.id, 1)} className="icon-btn">↓</AdminButton>}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </main>
  )
}
