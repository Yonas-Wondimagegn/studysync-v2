import { Fragment, useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import ChapterNotes from './ChapterNotes'
import { supabase } from './lib/supabase'

type Chapter = { id: string; title: string; position: number; resource_url: string | null; done: boolean; notes: number }
type Course = { id: string; name: string; credit_hours: number; position: number; resource_url: string | null; chapters: Chapter[] }
type Group = { id: string; name: string }
const percent = (chapters: Chapter[]) => chapters.length ? Math.round(chapters.filter((c) => c.done).length / chapters.length * 100) : 0

export default function Courses() {
  const [groups, setGroups] = useState<Group[]>([])
  const [groupId, setGroupId] = useState('')
  const [courses, setCourses] = useState<Course[]>([])
  const [invite, setInvite] = useState('')
  const [admin, setAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [groupName, setGroupName] = useState('')
  const [joinCode, setJoinCode] = useState('')
  const [courseName, setCourseName] = useState('')
  const [credits, setCredits] = useState(3)
  const [chapterDrafts, setChapterDrafts] = useState<Record<string, string>>({})
  const [open, setOpen] = useState('')
  const [editingChapter, setEditingChapter] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [noteChapter, setNoteChapter] = useState('')

  const load = useCallback(async (show = false) => {
    if (show) setLoading(true)
    setError('')
    try {
      const { data: memberships, error: memberError } = await supabase.from('group_members').select('group_id, role, study_groups(id,name)').order('joined_at')
      if (memberError) throw memberError
      const memberGroups = (memberships ?? []).flatMap((m: any) => m.study_groups ? [{ id: m.study_groups.id, name: m.study_groups.name, role: m.role }] : [])
      setGroups(memberGroups)
      const selected = memberGroups.find((g) => g.id === groupId) ?? memberGroups[0]
      if (!selected) { setCourses([]); setGroupId(''); setLoading(false); return }
      setGroupId(selected.id)
      setAdmin(selected.role === 'admin')
      const { data: inviteRows, error: inviteError } = await supabase.from('group_invites').select('code').eq('group_id', selected.id).is('revoked_at', null).limit(1)
      if (inviteError && selected.role === 'admin') throw inviteError
      setInvite(inviteRows?.[0]?.code ?? '')
      const { data: courseRows, error: courseError } = await supabase.from('catalog_courses').select('id,name,credit_hours,position,resource_url,catalog_chapters(id,title,position,resource_url)').eq('group_id', selected.id).is('archived_at', null).order('position').order('position', { referencedTable: 'catalog_chapters' })
      if (courseError) throw courseError
      const chapters = (courseRows ?? []).flatMap((c: any) => c.catalog_chapters ?? [])
      const chapterIds = chapters.map((c: any) => c.id)
      const [{ data: progress, error: progressError }, { data: notes, error: notesError }] = await Promise.all([
        chapterIds.length ? supabase.from('chapter_progress').select('chapter_id,done').in('chapter_id', chapterIds) : Promise.resolve({ data: [], error: null }),
        chapterIds.length ? supabase.from('chapter_notes').select('chapter_id').in('chapter_id', chapterIds) : Promise.resolve({ data: [], error: null }),
      ])
      if (progressError) throw progressError
      if (notesError) throw notesError
      const doneIds = new Set((progress ?? []).filter((r: any) => r.done).map((r: any) => r.chapter_id))
      const noteCounts = new Map<string, number>()
      for (const note of notes ?? []) noteCounts.set((note as any).chapter_id, (noteCounts.get((note as any).chapter_id) ?? 0) + 1)
      setCourses((courseRows ?? []).map((c: any) => ({ ...c, chapters: (c.catalog_chapters ?? []).map((ch: any) => ({ ...ch, done: doneIds.has(ch.id), notes: noteCounts.get(ch.id) ?? 0 })) })))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load the shared catalog.') }
    finally { setLoading(false) }
  }, [groupId])

  useEffect(() => { void Promise.resolve().then(() => load()) }, [load])

  async function change(action: () => PromiseLike<{ error: { message: string } | null }>, message: string) {
    setBusy(true); setError(''); setStatus('')
    try { const result = await action(); if (result.error) throw result.error; setStatus(message); await load() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save that change.') }
    finally { setBusy(false) }
  }

  async function createGroup(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('create_study_group', { p_name: groupName.trim() })
      if (rpcError) throw rpcError
      setGroupName(''); setGroupId(data as string); setStatus('Semester created. Share the invite code with classmates.'); await load()
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not create semester.') }
    finally { setBusy(false) }
  }

  async function joinGroup(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('')
    try { const { data, error: rpcError } = await supabase.rpc('join_study_group_by_code', { p_code: joinCode.trim() }); if (rpcError) throw rpcError; setJoinCode(''); setGroupId(data as string); setStatus('You joined the semester. Your progress starts at 0%.'); await load() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'That invite code could not be used.') }
    finally { setBusy(false) }
  }

  async function addCourse(e: FormEvent) {
    e.preventDefault(); if (!groupId || !courseName.trim()) return
    const result = await supabase.from('catalog_courses').insert({ group_id: groupId, name: courseName.trim(), credit_hours: credits, position: courses.length }).select('id').single()
    if (result.error) { setError(result.error.message); return }
    setCourseName(''); setStatus('Course added to the shared catalog.'); await load()
  }

  const totalCredits = courses.reduce((sum, c) => sum + c.credit_hours, 0)
  const overall = totalCredits ? Math.round(courses.reduce((sum, c) => sum + percent(c.chapters) * c.credit_hours, 0) / totalCredits) : 0

  if (loading) return <p role="status">Loading your semester…</p>
  return <section aria-labelledby="greeting">
    <h2 id="greeting">Your semester</h2>
    {groups.length > 1 && <label className="group-select">Semester <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
    {groups.length > 0 && <div className="overall"><div className="ring" role="img" aria-label={`Overall progress: ${overall}%`} style={{ background: `conic-gradient(var(--accent) ${overall}%, var(--track) 0)` }}><span>{overall}%</span></div><p>Overall progress across {totalCredits} credit hours</p></div>}
    <p className="feedback error" role="alert">{error}</p><p className="feedback success" role="status" aria-live="polite">{status}</p>
    {!groups.length ? <div className="onboarding"><h3>Join your classmates</h3><p>Enter the class invite code to see the shared courses. Your progress and notes stay private.</p><form onSubmit={joinGroup}><label htmlFor="join-code">Invite code</label><input id="join-code" value={joinCode} onChange={(e) => setJoinCode(e.target.value)} required /><button disabled={busy}>Join semester</button></form><p>Or start a semester catalog and invite your friends:</p><form onSubmit={createGroup}><label htmlFor="group-name">Semester name</label><input id="group-name" value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="e.g. Year 3, Semester 1" required /><button disabled={busy}>Create semester</button></form></div> : <>
      {admin && invite && <aside className="invite-box"><span>Class invite code</span><code>{invite}</code><button type="button" onClick={() => { void navigator.clipboard.writeText(invite); setStatus('Invite code copied.') }}>Copy code</button><small>Anyone with this code can join this semester.</small></aside>}
      {!courses.length ? <div className="empty-state"><h3>No courses yet</h3><p>Add the shared course outlines for this semester.</p></div> : <div className="grid">{courses.map((course) => {
        const isOpen = open === course.id; const coursePercent = percent(course.chapters)
        return <Fragment key={course.id}><button type="button" className={isOpen ? 'tile open' : 'tile'} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? '' : course.id)}><strong>{course.name}</strong><span className="pct">{coursePercent}%</span><progress max={100} value={coursePercent} aria-label={`${course.name} completion`} /><small>{course.credit_hours} credit hours</small></button>
          {isOpen && <div className="panel"><h3>{course.name}</h3>{course.resource_url && <a className="resource-link" href={course.resource_url} target="_blank" rel="noreferrer">Course resources ↗</a>}
          <ul className="chapter-list">{course.chapters.map((chapter) => <li key={chapter.id}>
            {editingChapter === chapter.id ? <form className="chapter-edit" onSubmit={async (e) => { e.preventDefault(); await change(() => supabase.from('catalog_chapters').update({ title: chapterTitle }).eq('id', chapter.id), 'Chapter title updated for everyone.'); setEditingChapter('') }}><input aria-label="Chapter title" value={chapterTitle} onChange={(e) => setChapterTitle(e.target.value)} required /><button disabled={busy}>Save</button><button type="button" className="quiet" onClick={() => setEditingChapter('')}>Cancel</button></form> : <>
              <label className="chapter-check"><input type="checkbox" checked={chapter.done} disabled={busy} onChange={() => void change(() => supabase.from('chapter_progress').upsert({ chapter_id: chapter.id, done: !chapter.done }, { onConflict: 'user_id,chapter_id' }), `${chapter.title} marked ${chapter.done ? 'incomplete' : 'complete'}.`)} /><span>{chapter.title}</span></label>
              <div className="chapter-actions">{chapter.resource_url && <a className="quiet resource-link" href={chapter.resource_url} target="_blank" rel="noreferrer">Resource ↗</a>}<button className="quiet" type="button" onClick={() => setNoteChapter(noteChapter === chapter.id ? '' : chapter.id)}>Note{chapter.notes > 0 ? ` · ${chapter.notes}` : ''}</button>{admin && <><button className="quiet" type="button" onClick={() => { setEditingChapter(chapter.id); setChapterTitle(chapter.title) }}>Rename</button><button className="quiet" type="button" onClick={() => { const url = window.prompt('Drive folder link for this chapter:', chapter.resource_url ?? ''); if (url !== null) void change(() => supabase.from('catalog_chapters').update({ resource_url: url.trim() || null }).eq('id', chapter.id), 'Chapter resource saved.') }}>Link</button><button className="quiet" type="button" onClick={() => { if (window.confirm(`Archive “${chapter.title}” from the shared catalog?`)) void change(() => supabase.from('catalog_chapters').update({ archived_at: new Date().toISOString() }).eq('id', chapter.id), 'Chapter archived for everyone.') }}>Archive</button></>}</div>
              {noteChapter === chapter.id && <ChapterNotes chapterId={chapter.id} onChange={() => void load()} />}
            </>}
          </li>)}</ul>
          {admin && <><label htmlFor={`chapters-${course.id}`}>Add chapters, one per line</label><textarea id={`chapters-${course.id}`} rows={3} value={chapterDrafts[course.id] ?? ''} onChange={(e) => setChapterDrafts((old) => ({ ...old, [course.id]: e.target.value }))} /><button type="button" disabled={busy || !chapterDrafts[course.id]?.trim()} onClick={async () => { const titles = (chapterDrafts[course.id] ?? '').split('\n').map((s) => s.trim()).filter(Boolean); const start = course.chapters.length ? Math.max(...course.chapters.map((c) => c.position)) + 1 : 0; await change(() => supabase.from('catalog_chapters').insert(titles.map((title, i) => ({ course_id: course.id, title, position: start + i }))), `${titles.length} shared chapter(s) added.`); setChapterDrafts((old) => ({ ...old, [course.id]: '' })) }}>Add chapters</button><div className="catalog-actions"><button className="quiet" type="button" onClick={() => { const name = window.prompt('Course name:', course.name); if (name?.trim()) void change(() => supabase.from('catalog_courses').update({ name: name.trim() }).eq('id', course.id), 'Course updated for everyone.') }}>Rename course</button><button className="quiet" type="button" onClick={() => { const url = window.prompt('Drive folder link for this course:', course.resource_url ?? ''); if (url !== null) void change(() => supabase.from('catalog_courses').update({ resource_url: url.trim() || null }).eq('id', course.id), 'Course resource saved.') }}>Course resource</button><button className="quiet" type="button" onClick={() => { if (window.confirm(`Archive ${course.name} from the shared catalog?`)) void change(() => supabase.from('catalog_courses').update({ archived_at: new Date().toISOString() }).eq('id', course.id), 'Course archived for everyone.') }}>Archive course</button></div></>}
        </div>}</Fragment>
      })}</div>}
      {admin && <form className="add-course" onSubmit={addCourse}><label htmlFor="course-name">Course name</label><input id="course-name" value={courseName} onChange={(e) => setCourseName(e.target.value)} required /><label htmlFor="course-credits">Credit hours</label><input id="course-credits" type="number" min={1} max={10} value={credits} onChange={(e) => setCredits(Number(e.target.value))} /><button disabled={busy}>Add course</button></form>}
    </>}
  </section>
}
