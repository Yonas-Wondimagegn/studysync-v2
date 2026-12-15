import { useCallback, useEffect, useState } from 'react'
import type { ClipboardEvent, FormEvent } from 'react'
import { supabase } from './lib/supabase'

type Note = { id: string; body: string; link_url: string | null; image_path: string | null; image_url?: string }
type Props = { chapterId: string; onChange: () => void }
const bucket = 'note-images'

export default function ChapterNotes({ chapterId, onChange }: Props) {
  const [notes, setNotes] = useState<Note[]>([])
  const [body, setBody] = useState('')
  const [link, setLink] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const { data, error: queryError } = await supabase.from('chapter_notes').select('id,body,link_url,image_path').eq('chapter_id', chapterId).order('created_at', { ascending: false })
    if (queryError) { setError(queryError.message); return }
    const rows = await Promise.all((data ?? []).map(async (row) => {
      if (!row.image_path) return row as Note
      const { data: signed } = await supabase.storage.from(bucket).createSignedUrl(row.image_path, 3600)
      return { ...row, image_url: signed?.signedUrl } as Note
    }))
    setNotes(rows)
  }, [chapterId])
  useEffect(() => { void Promise.resolve().then(() => load()) }, [load])

  function pastedImage(event: ClipboardEvent<HTMLTextAreaElement>) {
    const file = Array.from(event.clipboardData.items).find((item) => item.type.startsWith('image/'))?.getAsFile()
    if (file) { event.preventDefault(); setImage(file) }
  }

  async function save(event: FormEvent) {
    event.preventDefault(); if (!body.trim() && !link.trim() && !image) return
    if (link.trim()) {
      try {
        const parsedLink = new URL(link.trim())
        if (!['http:', 'https:'].includes(parsedLink.protocol)) throw new Error('Use a web link that starts with https:// or http://.')
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Enter a valid web link.')
        return
      }
    }
    if (image && (!['image/png', 'image/jpeg', 'image/webp'].includes(image.type) || image.size > 5 * 1024 * 1024)) { setError('Choose a PNG, JPEG, or WebP image smaller than 5 MB.'); return }
    setBusy(true); setError('')
    try {
      const { data: userResult, error: userError } = await supabase.auth.getUser()
      if (userError || !userResult.user) throw userError ?? new Error('Please sign in again.')
      const noteId = crypto.randomUUID()
      const imagePath = image ? `${userResult.user.id}/${noteId}/${crypto.randomUUID()}.${image.type.split('/')[1] === 'jpeg' ? 'jpg' : image.type.split('/')[1]}` : null
      const { error: insertError } = await supabase.from('chapter_notes').insert({ id: noteId, chapter_id: chapterId, body: body.trim(), link_url: link.trim() || null, image_path: imagePath })
      if (insertError) throw insertError
      if (image && imagePath) {
        const { error: uploadError } = await supabase.storage.from(bucket).upload(imagePath, image, { contentType: image.type, upsert: false })
        if (uploadError) { await supabase.from('chapter_notes').delete().eq('id', noteId); throw uploadError }
      }
      setBody(''); setLink(''); setImage(null); await load(); onChange()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save note.') }
    finally { setBusy(false) }
  }

  async function remove(note: Note) {
    setBusy(true); setError('')
    try { if (note.image_path) { const { error: imageError } = await supabase.storage.from(bucket).remove([note.image_path]); if (imageError) throw imageError } const { error: deleteError } = await supabase.from('chapter_notes').delete().eq('id', note.id); if (deleteError) throw deleteError; await load(); onChange() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete note.') }
    finally { setBusy(false) }
  }

  return <section className="notes-panel" aria-label="Private chapter notes"><h4>Your private notes</h4><form onSubmit={save}><label htmlFor={`note-body-${chapterId}`}>Note text</label><textarea id={`note-body-${chapterId}`} rows={3} value={body} onChange={(e) => setBody(e.target.value)} onPaste={pastedImage} placeholder="Write a summary or paste an image…" /><label htmlFor={`note-link-${chapterId}`}>Related link</label><input id={`note-link-${chapterId}`} type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" /><label htmlFor={`note-image-${chapterId}`}>Photo (PNG, JPEG, WebP; up to 5 MB)</label><input id={`note-image-${chapterId}`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />{image && <small>Ready: {image.name}</small>}<button disabled={busy || (!body.trim() && !link.trim() && !image)}>{busy ? 'Saving…' : 'Save note'}</button></form>{error && <p className="feedback error" role="alert">{error}</p>}{notes.length ? <ul className="notes-list">{notes.map((note) => <li key={note.id}><div>{note.body && <p>{note.body}</p>}{note.link_url && <a href={note.link_url} target="_blank" rel="noreferrer">Open related link ↗</a>}{note.image_url && <a href={note.image_url} target="_blank" rel="noreferrer"><img src={note.image_url} alt="Attached note" /></a>}</div><button type="button" className="quiet" disabled={busy} onClick={() => void remove(note)}>Delete</button></li>)}</ul> : <p className="muted">No notes yet. These are visible only to you.</p>}</section>
}
