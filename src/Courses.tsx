import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import ChapterNotes from './ChapterNotes'
import { supabase } from './lib/supabase'
import { queueChapterProgress, readOfflineSnapshot, readPendingProgress, saveOfflineSnapshot, savePendingProgress } from './lib/offline'

type Chapter = {
  id: string
  title: string
  position: number
  resource_url: string | null
  archived_at: string | null
  done: boolean
  hasProgress: boolean
  notes: number
}
type Course = {
  id: string
  name: string
  credit_hours: number
  position: number
  resource_url: string | null
  archived_at: string | null
  chapters: Chapter[]
  canDelete: boolean
  exam_date: string | null
}
type Group = { id: string; name: string; role: 'admin' | 'member'; courseCount: number; isOwner: boolean; share_progress?: boolean }
type ArchivedItem = { id: string; courseId: string; name: string; courseName: string; kind: 'course' | 'chapter' }

const percent = (chapters: Chapter[]) =>
  chapters.length ? Math.round(chapters.filter((chapter) => chapter.done).length / chapters.length * 100) : 0

function localDate() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function streakLength(days: string[]) {
  const completedDays = new Set(days)
  const today = new Date(`${localDate()}T00:00:00Z`)
  if (!completedDays.has(localDate())) today.setUTCDate(today.getUTCDate() - 1)
  let streak = 0
  while (completedDays.has(today.toISOString().slice(0, 10))) {
    streak += 1
    today.setUTCDate(today.getUTCDate() - 1)
  }
  return streak
}

function examPlan(course: Course) {
  if (!course.exam_date) return null
  const [year, month, day] = course.exam_date.split('-').map(Number)
  const exam = new Date(year, month - 1, day)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const daysUntil = Math.round((exam.getTime() - today.getTime()) / 86_400_000)
  const chaptersLeft = course.chapters.filter((chapter) => !chapter.done).length
  const formattedDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(exam)
  if (daysUntil < 0) {
    return { title: `Exam date passed · ${formattedDate}`, detail: chaptersLeft ? `${chaptersLeft} chapter${chaptersLeft === 1 ? '' : 's'} still unchecked` : 'All chapters are complete' }
  }
  if (chaptersLeft === 0) {
    return { title: daysUntil === 0 ? 'Exam today' : `Exam in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`, detail: 'All chapters complete. You’re ready.' }
  }
  const studyDays = Math.max(1, daysUntil)
  const perDay = Math.ceil(chaptersLeft / studyDays)
  return {
    title: daysUntil === 0 ? 'Exam today' : `Exam in ${daysUntil} day${daysUntil === 1 ? '' : 's'}`,
    detail: `${chaptersLeft} chapter${chaptersLeft === 1 ? '' : 's'} left · ${perDay} per day for ${studyDays} study day${studyDays === 1 ? '' : 's'}`,
  }
}

type ClassProgress = { available: boolean; participants: number; required: number; chapters: Array<{ chapter_id: string; done_count: number; participants: number }> }

export default function Courses({ userId }: { userId: string }) {
  const [groups, setGroups] = useState<Group[]>([])
  const [groupId, setGroupId] = useState('')
  const [courses, setCourses] = useState<Course[]>([])
  const [archived, setArchived] = useState<ArchivedItem[]>([])
  const [invite, setInvite] = useState('')
  const [inviteDraft, setInviteDraft] = useState('')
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
  const [openCourse, setOpenCourse] = useState('')
  const [editingChapter, setEditingChapter] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterResource, setChapterResource] = useState('')
  const [noteChapter, setNoteChapter] = useState('')
  const [streak, setStreak] = useState(0)
  const [examDrafts, setExamDrafts] = useState<Record<string, string>>({})
  const [offline, setOffline] = useState(!navigator.onLine)
  const [pendingCount, setPendingCount] = useState(() => readPendingProgress(userId).length)
  const [classProgress, setClassProgress] = useState<ClassProgress | null>(null)
  const [classProgressBusy, setClassProgressBusy] = useState(false)
  const selectedGroup = groups.find((group) => group.id === groupId)

  const load = useCallback(async (showLoading = false, preferredGroupId = groupId) => {
    if (showLoading) setLoading(true)
    setError('')
    try {
      const { data: memberships, error: memberError } = await supabase
        .from('group_members')
        .select('group_id, user_id, role, share_progress, study_groups(id,name,owner_id,catalog_courses(id,archived_at))')
        .order('joined_at')
      if (memberError) throw memberError
      const memberGroups: Group[] = (memberships ?? []).flatMap((row: any) =>
        row.study_groups ? [{
          id: row.study_groups.id,
          name: row.study_groups.name,
          role: row.role,
          share_progress: Boolean(row.share_progress),
          isOwner: row.user_id === row.study_groups.owner_id,
          courseCount: (row.study_groups.catalog_courses ?? []).filter((course: any) => !course.archived_at).length,
        }] : [],
      )
      setGroups(memberGroups)
      const selected = memberGroups.find((group) => group.id === preferredGroupId) ?? memberGroups[0]
      if (!selected) {
        setCourses([])
        setArchived([])
        setGroupId('')
        setInvite('')
        setAdmin(false)
        setStreak(0)
        setExamDrafts({})
        return
      }
      setGroupId(selected.id)
      setAdmin(selected.role === 'admin')

      const [{ data: inviteRows, error: inviteError }, { data: courseRows, error: courseError }, { data: dayRows, error: daysError }] = await Promise.all([
        supabase.from('group_invites').select('code').eq('group_id', selected.id).is('revoked_at', null).limit(1),
        supabase.from('catalog_courses').select('id,name,credit_hours,position,resource_url,archived_at,catalog_chapters(id,title,position,resource_url,archived_at)').eq('group_id', selected.id).order('position').order('position', { referencedTable: 'catalog_chapters' }),
        supabase.from('study_days').select('study_date').order('study_date', { ascending: false }).limit(400),
      ])
      if (inviteError && selected.role === 'admin') throw inviteError
      if (courseError) throw courseError
      if (daysError) throw daysError
      const allChapters = (courseRows ?? []).flatMap((course: any) => course.catalog_chapters ?? [])
      const chapterIds = allChapters.map((chapter: any) => chapter.id)
      const courseIds = (courseRows ?? []).map((course: any) => course.id)
      const [{ data: progressRows, error: progressError }, { data: noteRows, error: notesError }, { data: examRows, error: examsError }] = await Promise.all([
        chapterIds.length ? supabase.from('chapter_progress').select('chapter_id,done').in('chapter_id', chapterIds) : Promise.resolve({ data: [], error: null }),
        chapterIds.length ? supabase.from('chapter_notes').select('chapter_id').in('chapter_id', chapterIds) : Promise.resolve({ data: [], error: null }),
        courseIds.length ? supabase.from('course_exam_dates').select('course_id,exam_date').in('course_id', courseIds) : Promise.resolve({ data: [], error: null }),
      ])
      if (progressError) throw progressError
      if (notesError) throw notesError
      if (examsError) throw examsError

      const progressByChapter = new Map<string, { done: boolean; exists: boolean }>()
      for (const row of progressRows ?? []) progressByChapter.set((row as any).chapter_id, { done: Boolean((row as any).done), exists: true })
      const noteCounts = new Map<string, number>()
      for (const row of noteRows ?? []) noteCounts.set((row as any).chapter_id, (noteCounts.get((row as any).chapter_id) ?? 0) + 1)
      const examDates = new Map<string, string>()
      for (const row of examRows ?? []) examDates.set((row as any).course_id, (row as any).exam_date)

      const deleted: ArchivedItem[] = []
      const activeCourses: Course[] = (courseRows ?? []).flatMap((raw: any) => {
        const rawChapters = raw.catalog_chapters ?? []
        if (raw.archived_at) {
          deleted.push({ id: raw.id, courseId: raw.id, name: raw.name, courseName: raw.name, kind: 'course' })
          return []
        }
        const chapters: Chapter[] = rawChapters.map((chapter: any) => {
          if (chapter.archived_at) deleted.push({ id: chapter.id, courseId: raw.id, name: chapter.title, courseName: raw.name, kind: 'chapter' })
          const progress = progressByChapter.get(chapter.id)
          return {
            ...chapter,
            done: progress?.done ?? false,
            hasProgress: progress?.exists ?? false,
            notes: noteCounts.get(chapter.id) ?? 0,
          }
        }).filter((chapter: Chapter) => !chapter.archived_at)
        const canDelete = rawChapters.every((chapter: any) =>
          !progressByChapter.has(chapter.id) && !noteCounts.has(chapter.id),
        )
        return [{ ...raw, chapters, canDelete, exam_date: examDates.get(raw.id) ?? null }]
      })
      setInvite(inviteRows?.[0]?.code ?? '')
      setInviteDraft(inviteRows?.[0]?.code ?? '')
      setCourses(activeCourses)
      setExamDrafts(Object.fromEntries(activeCourses.map((course) => [course.id, course.exam_date ?? ''])))
      setArchived(deleted)
      setStreak(streakLength((dayRows ?? []).map((row: any) => row.study_date)))
      setClassProgress(null)
      setOffline(!navigator.onLine)
      saveOfflineSnapshot(userId, {
        groups: memberGroups, groupId: selected.id, courses: activeCourses, archived: deleted,
        admin: selected.role === 'admin', streak: streakLength((dayRows ?? []).map((row: any) => row.study_date)),
        studyDays: (dayRows ?? []).map((row: any) => row.study_date), savedAt: Date.now(),
      })
      setPendingCount(readPendingProgress(userId).length)
    } catch (cause) {
      const cached = readOfflineSnapshot(userId, preferredGroupId)
      const isNetworkFailure = !navigator.onLine || cause instanceof TypeError || (cause instanceof Error && /fetch|network|offline|connection/i.test(cause.message))
      if (cached && isNetworkFailure) {
        const pending = readPendingProgress(userId)
        const pendingByChapter = new Map(pending.map((item) => [item.chapter_id, item]))
        const cachedCourses = cached.courses as unknown as Course[]
        setGroups(cached.groups as unknown as Group[])
        setGroupId(cached.groupId)
        setAdmin(cached.admin)
        setArchived(cached.archived as unknown as ArchivedItem[])
        setCourses(cachedCourses.map((course) => ({ ...course, chapters: course.chapters.map((chapter) => ({ ...chapter, done: pendingByChapter.get(chapter.id)?.done ?? chapter.done })) })))
        setStreak(cached.streak)
        setInvite('')
        setExamDrafts(Object.fromEntries(cachedCourses.map((course) => [course.id, course.exam_date ?? ''])))
        setClassProgress(null)
        setOffline(true)
        setPendingCount(pending.length)
        setStatus('Offline view: showing the last saved courses. Notes, class totals, and admin changes need a connection.')
        setError('')
      } else setError(cause instanceof Error ? cause.message : 'Could not load this semester. Check the latest Supabase migration and try again.')
    } finally {
      setLoading(false)
    }
  }, [groupId, userId])

  useEffect(() => { void Promise.resolve().then(() => load()) }, [load])

  const syncPendingProgress = useCallback(async () => {
    if (!navigator.onLine) { setOffline(true); return }
    setOffline(false)
    const pending = readPendingProgress(userId)
    if (!pending.length) { setPendingCount(0); return }
    const failed = [] as typeof pending
    for (const item of pending) {
      try {
        const { error: progressError } = await supabase.from('chapter_progress').upsert(
          { chapter_id: item.chapter_id, done: item.done }, { onConflict: 'user_id,chapter_id' },
        )
        if (progressError) { failed.push(item); continue }
        if (item.study_date) {
          const { error: dayError } = await supabase.from('study_days').upsert(
            { study_date: item.study_date }, { onConflict: 'user_id,study_date', ignoreDuplicates: true },
          )
          if (dayError) { failed.push(item); continue }
        }
      } catch {
        failed.push(item)
      }
    }
    savePendingProgress(userId, failed)
    setPendingCount(failed.length)
    if (failed.length) setStatus('Some offline progress is still waiting to sync. Keep the app open while connected and try Sync now.')
    else if (pending.length) { setStatus('Offline progress synced.'); await load() }
  }, [load, userId])

  useEffect(() => {
    const onOnline = () => { void syncPendingProgress() }
    const onOffline = () => setOffline(true)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    if (navigator.onLine) window.setTimeout(() => { void syncPendingProgress() }, 0)
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline) }
  }, [syncPendingProgress])

  async function setShareProgress(share: boolean) {
    if (!groupId) return
    setClassProgressBusy(true)
    const { error: rpcError } = await supabase.rpc('set_class_progress_sharing', { p_group_id: groupId, p_share: share })
    if (rpcError) setError(rpcError.message)
    else {
      setGroups((current) => current.map((group) => group.id === groupId ? { ...group, share_progress: share } : group))
      setStatus(share ? 'Your completion counts are included anonymously for this semester.' : 'Your completion counts are no longer included.')
      setClassProgress(null)
    }
    setClassProgressBusy(false)
  }

  async function loadClassProgress() {
    if (!groupId || !navigator.onLine) { setError('Connect to the internet to load class totals.'); return }
    setClassProgressBusy(true)
    const { data, error: rpcError } = await supabase.rpc('get_anonymous_class_progress', { p_group_id: groupId })
    if (rpcError) setError(rpcError.message)
    else setClassProgress(data as ClassProgress)
    setClassProgressBusy(false)
  }

  async function change(action: () => PromiseLike<{ error: { message: string } | null }>, message: string) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const result = await action()
      if (result.error) throw result.error
      setStatus(message)
      await load()
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save that change.')
      return false
    } finally {
      setBusy(false)
    }
  }

  async function createGroup(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('create_study_group', { p_name: groupName.trim() })
      if (rpcError) {
        if (rpcError.code === '23505') throw new Error('You already have a semester with that name. Try adding the term, such as “Year 3, Semester 2”.')
        throw rpcError
      }
      const newGroupId = data as string
      setGroupName('')
      setGroupId(newGroupId)
      setOpenCourse('')
      setNoteChapter('')
      await load(false, newGroupId)
      setStatus('New semester created. Your existing semesters are still available in the semester selector.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create semester.')
    } finally {
      setBusy(false)
    }
  }

  async function joinGroup(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data, error: rpcError } = await supabase.rpc('join_study_group_by_code', { p_code: joinCode.trim() })
      if (rpcError) throw rpcError
      setJoinCode('')
      setGroupId(data as string)
      setStatus('You joined the semester. Your progress starts at 0%.')
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That invite code could not be used.')
    } finally {
      setBusy(false)
    }
  }

  async function addCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!groupId || !courseName.trim()) return
    setBusy(true)
    const { error: insertError } = await supabase.from('catalog_courses').insert({
      group_id: groupId,
      name: courseName.trim(),
      credit_hours: credits,
      position: courses.length,
    })
    setBusy(false)
    if (insertError) { setError(insertError.message); return }
    setCourseName('')
    setStatus('Course added to the shared catalog.')
    await load()
  }

  async function saveExamDate(course: Course, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const examDate = examDrafts[course.id] ?? ''
    if (!examDate) {
      setError('Choose an exam date or use Clear date to remove the plan.')
      return
    }
    await change(
      () => supabase.from('course_exam_dates').upsert(
        { course_id: course.id, exam_date: examDate },
        { onConflict: 'user_id,course_id' },
      ),
      `Exam plan saved for ${course.name}.`,
    )
  }

  async function clearExamDate(course: Course) {
    setExamDrafts((current) => ({ ...current, [course.id]: '' }))
    if (!course.exam_date) return
    await change(
      () => supabase.from('course_exam_dates').delete().eq('course_id', course.id),
      `Exam date removed for ${course.name}.`,
    )
  }

  async function markChapter(chapter: Chapter) {
    const nextDone = !chapter.done
    if (!navigator.onLine) {
      const count = queueChapterProgress(userId, chapter.id, nextDone, nextDone ? localDate() : undefined)
      setCourses((current) => current.map((course) => ({ ...course, chapters: course.chapters.map((item) => item.id === chapter.id ? { ...item, done: nextDone, hasProgress: true } : item) })))
      setPendingCount(count)
      const pending = readPendingProgress(userId)
      const updatedCourses = courses.map((course) => ({ ...course, chapters: course.chapters.map((item) => item.id === chapter.id ? { ...item, done: nextDone, hasProgress: true } : item) }))
      const cachedDays = readOfflineSnapshot(userId, groupId)?.studyDays ?? []
      const studyDays = [...new Set([...cachedDays, ...pending.flatMap((item) => item.study_date ? [item.study_date] : [])])]
      saveOfflineSnapshot(userId, { groups: groups as unknown as Array<Record<string, unknown>>, groupId, courses: updatedCourses as unknown as Array<Record<string, unknown>>, archived: archived as unknown as Array<Record<string, unknown>>, admin, streak: streakLength(studyDays), studyDays, savedAt: Date.now() })
      setStatus(`${chapter.title} saved on this device. It will sync when you’re online.`)
      return
    }
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const { error: saveError } = await supabase.from('chapter_progress').upsert(
        { chapter_id: chapter.id, done: nextDone },
        { onConflict: 'user_id,chapter_id' },
      )
      if (saveError) throw saveError
      if (nextDone) {
        const { error: dayError } = await supabase.from('study_days').upsert(
          { study_date: localDate() },
          { onConflict: 'user_id,study_date', ignoreDuplicates: true },
        )
        if (dayError) throw dayError
      }
      setStatus(`${chapter.title} marked ${nextDone ? 'complete' : 'incomplete'}.`)
      await load()
    } catch (cause) {
      if (cause instanceof TypeError || (cause instanceof Error && /fetch|network|offline|connection/i.test(cause.message))) {
        const count = queueChapterProgress(userId, chapter.id, nextDone, nextDone ? localDate() : undefined)
        setPendingCount(count)
        setCourses((current) => current.map((course) => ({ ...course, chapters: course.chapters.map((item) => item.id === chapter.id ? { ...item, done: nextDone, hasProgress: true } : item) })))
        setOffline(true)
        setStatus(`${chapter.title} saved on this device. It will sync when you’re online.`)
      } else setError(cause instanceof Error ? cause.message : 'Could not save study progress.')
    } finally {
      setBusy(false)
    }
  }

  async function saveInvite(event: FormEvent) {
    event.preventDefault()
    const { error: rpcError } = await supabase.rpc('set_study_group_invite_code', {
      p_group_id: groupId,
      p_code: inviteDraft.trim().toUpperCase(),
    })
    if (rpcError) { setError(rpcError.message); return }
    setInvite(inviteDraft.trim().toUpperCase())
    setStatus('Semester join code updated. Share the new code with classmates.')
    await load()
  }

  async function saveCourse(course: Course, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const creditHours = Number(form.get('credit_hours'))
    const resourceUrl = String(form.get('resource_url') ?? '').trim()
    if (resourceUrl && !/^https?:\/\//i.test(resourceUrl)) { setError('Resource links must start with https:// or http://'); return }
    await change(
      () => supabase.from('catalog_courses').update({ name, credit_hours: creditHours, resource_url: resourceUrl || null }).eq('id', course.id),
      `${name} updated for everyone.`,
    )
  }

  async function saveChapter(chapter: Chapter, event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = chapterTitle.trim()
    const resourceUrl = chapterResource.trim()
    if (resourceUrl && !/^https?:\/\//i.test(resourceUrl)) { setError('Resource links must start with https:// or http://'); return }
    const saved = await change(
      () => supabase.from('catalog_chapters').update({ title, resource_url: resourceUrl || null }).eq('id', chapter.id),
      `${title} updated for everyone.`,
    )
    if (saved) setEditingChapter('')
  }

  async function addChapters(course: Course) {
    const titles = (chapterDrafts[course.id] ?? '').split('\n').map((title) => title.trim()).filter(Boolean)
    if (!titles.length) return
    const startingPosition = course.chapters.length ? Math.max(...course.chapters.map((chapter) => chapter.position)) + 1 : 0
    const saved = await change(
      () => supabase.from('catalog_chapters').insert(titles.map((title, index) => ({
        course_id: course.id,
        title,
        position: startingPosition + index,
      }))),
      `${titles.length} chapter${titles.length === 1 ? '' : 's'} added to the shared catalog.`,
    )
    if (saved) setChapterDrafts((current) => ({ ...current, [course.id]: '' }))
  }

  async function archive(kind: 'course' | 'chapter', id: string, name: string) {
    const table = kind === 'course' ? 'catalog_courses' : 'catalog_chapters'
    await change(() => supabase.from(table).update({ archived_at: new Date().toISOString() }).eq('id', id), `${name} archived. You can restore it from Admin tools.`)
  }

  async function restore(item: ArchivedItem) {
    const table = item.kind === 'course' ? 'catalog_courses' : 'catalog_chapters'
    await change(() => supabase.from(table).update({ archived_at: null }).eq('id', item.id), `${item.name} restored to the shared catalog.`)
  }

  async function deleteEmptyCourse(course: Course) {
    if (!course.canDelete || !window.confirm(`Permanently delete ${course.name}? No student progress or notes exist for it.`)) return
    const { error: deleteError } = await supabase.rpc('delete_empty_catalog_course', { p_course_id: course.id })
    if (deleteError) { setError(deleteError.message); return }
    setStatus(`${course.name} permanently deleted.`)
    await load()
  }

  async function deleteEmptySemester() {
    if (!selectedGroup?.isOwner) return
    const confirmed = window.confirm(
      `Permanently delete “${selectedGroup.name}”? This removes its course catalog, invite code, and exam dates. It is allowed only when no classmates have joined and no progress or notes exist.`,
    )
    if (!confirmed) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const { error: deleteError } = await supabase.rpc('delete_empty_study_group', { p_group_id: selectedGroup.id })
      if (deleteError) throw deleteError
      setGroupId('')
      setOpenCourse('')
      setNoteChapter('')
      await load(false, '')
      setStatus(`${selectedGroup.name} was deleted. Your other semesters are still available.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This semester could not be deleted.')
    } finally {
      setBusy(false)
    }
  }

  const totalCredits = courses.reduce((sum, course) => sum + course.credit_hours, 0)
  const overall = totalCredits
    ? Math.round(courses.reduce((sum, course) => sum + percent(course.chapters) * course.credit_hours, 0) / totalCredits)
    : 0
  const nextStudy = useMemo(() => {
    const candidates = courses
      .map((course) => ({ course, progress: percent(course.chapters) }))
      .filter(({ course }) => course.chapters.some((chapter) => !chapter.done))
      .sort((first, second) => first.progress - second.progress)
    const course = candidates[0]?.course
    return course ? { course, chapter: course.chapters.find((chapter) => !chapter.done)! } : null
  }, [courses])

  function openNextChapter() {
    if (!nextStudy) return
    setOpenCourse(nextStudy.course.id)
    window.setTimeout(() => {
      const checkbox = document.getElementById(`chapter-check-${nextStudy.chapter.id}`)
      checkbox?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      checkbox?.focus()
    }, 0)
  }

  if (loading) return <p role="status" aria-live="polite">Loading your semester…</p>

  return (
    <section aria-labelledby="greeting">
      <h2 id="greeting">Your semester</h2>
      {groups.length > 1 && (
        <label className="group-select" htmlFor="semester-select">Current semester
          <select id="semester-select" value={groupId} onChange={(event) => setGroupId(event.target.value)}>
            {groups.map((group) => <option key={group.id} value={group.id}>
              {group.name} · {group.courseCount} course{group.courseCount === 1 ? '' : 's'} · {group.role === 'admin' ? 'Admin' : 'Member'}
            </option>)}
          </select>
        </label>
      )}
      {groups.length > 0 && (
        <details className="new-semester">
          <summary>Create another semester</summary>
          <div>
            <p className="muted">Your current semesters and their progress stay saved. You can switch between them at any time.</p>
            <form onSubmit={createGroup}>
              <label htmlFor="new-group-name">New semester name</label>
              <input id="new-group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Year 3, Semester 2" required />
              <button type="submit" disabled={busy || !groupName.trim()}>Create semester</button>
            </form>
          </div>
        </details>
      )}
      {groups.length > 0 && (
        <div className="overall">
          <div className="ring" role="img" aria-label={`Overall progress: ${overall}% across ${totalCredits} credit hours`} style={{ background: `conic-gradient(var(--accent) ${overall}%, var(--track) 0)` }}>
            <span aria-hidden="true">{overall}%</span>
          </div>
          <p>Overall progress across {totalCredits} credit hours</p>
          <div className="streak-card"><strong>{streak} day{streak === 1 ? '' : 's'}</strong><span>current study streak</span></div>
        </div>
      )}
      <p className="feedback error" role="alert">{error}</p>
      <p className="feedback success" role="status" aria-live="polite">{status}</p>
      {offline && <aside className="offline-banner" role="status"><strong>You’re offline</strong><span>Saved courses are available on this device. {pendingCount ? `${pendingCount} progress change${pendingCount === 1 ? '' : 's'} waiting to sync.` : 'Changes will sync when connected.'}</span>{pendingCount > 0 && <button type="button" disabled={!navigator.onLine || busy} onClick={() => void syncPendingProgress()}>Sync now</button>}</aside>}

      {!groups.length ? (
        <div className="onboarding">
          <h3>Join your classmates</h3>
          <p>Enter the class invite code to see shared courses. Your progress and notes stay private.</p>
          <form onSubmit={joinGroup}>
            <label htmlFor="join-code">Class invite code</label>
            <input id="join-code" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} autoCapitalize="characters" required />
            <button disabled={busy}>Join semester</button>
          </form>
          <p>Or create a semester and invite classmates:</p>
          <form onSubmit={createGroup}>
            <label htmlFor="group-name">Semester name</label>
            <input id="group-name" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="e.g. Year 3, Semester 1" required />
            <button disabled={busy}>Create semester</button>
          </form>
        </div>
      ) : (
        <>
          {admin && (
            <details className="admin-tools">
              <summary>Admin tools</summary>
              <div className="admin-tools-content">
                <form className="invite-form" onSubmit={saveInvite}>
                  <label htmlFor="custom-code">Class join code</label>
                  <p className="muted">Use 6–24 letters or numbers, such as ST3RD1SEM.</p>
                  <div className="inline-form">
                    <input id="custom-code" value={inviteDraft} onChange={(event) => setInviteDraft(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24))} minLength={6} maxLength={24} required />
                    <button type="submit" disabled={busy || inviteDraft === invite}>Save code</button>
                  </div>
                </form>
                <div className="invite-box" aria-label="Current class invite code">
                  <span>Current invite code</span><code>{invite}</code>
                  <button type="button" onClick={() => { void navigator.clipboard.writeText(invite); setStatus('Invite code copied.') }}>Copy code</button>
                  <small>Anyone with this code can join this semester.</small>
                </div>
                <section className="archived-section" aria-labelledby="archived-heading">
                  <h3 id="archived-heading">Archived courses and chapters</h3>
                  {!archived.length ? <p className="muted">Nothing archived.</p> : (
                    <ul className="archived-list">
                      {archived.map((item) => (
                        <li key={`${item.kind}-${item.id}`}>
                          <div><strong>{item.name}</strong><small>{item.kind === 'course' ? 'Course' : `Chapter · ${item.courseName}`}</small></div>
                          <button type="button" className="quiet" disabled={busy} onClick={() => void restore(item)}>Restore</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                {selectedGroup?.isOwner && (
                  <section className="delete-semester" aria-labelledby="delete-semester-heading">
                    <h3 id="delete-semester-heading">Delete this semester</h3>
                    <p>For accidental semesters only. This removes the catalog, invite code, and exam dates. It is available only while you are the only member and there is no progress or notes.</p>
                    <button type="button" className="danger" disabled={busy} onClick={() => void deleteEmptySemester()}>
                      Delete empty semester
                    </button>
                  </section>
                )}
              </div>
            </details>
          )}

          {nextStudy && (
            <aside className="study-next" aria-labelledby="study-next-heading">
              <div><p className="eyebrow">A good place to start</p><h3 id="study-next-heading">Study next</h3><p>{nextStudy.course.name} · {nextStudy.chapter.title}</p></div>
              <button type="button" onClick={openNextChapter}>Open chapter</button>
            </aside>
          )}

          <details className="class-progress" onToggle={(event) => { if (event.currentTarget.open && !classProgress && navigator.onLine) void loadClassProgress() }}>
            <summary>Anonymous class progress</summary>
            <div className="class-progress-content">
              <label className="share-progress-toggle"><input type="checkbox" checked={Boolean(selectedGroup?.share_progress)} disabled={classProgressBusy || offline} onChange={(event) => void setShareProgress(event.target.checked)} /><span>Include my progress in anonymous totals</span></label>
              <p className="muted">Your name and individual chapters are never shown. Totals appear only after at least 3 classmates opt in. This setting applies to this semester.</p>
              {!navigator.onLine && <p className="muted">Connect to load the latest class totals.</p>}
              {classProgress && (classProgress.available
                ? <ul className="class-progress-list">{classProgress.chapters.map((entry) => {
                  const chapter = courses.flatMap((course) => course.chapters).find((item) => item.id === entry.chapter_id)
                  return chapter ? <li key={entry.chapter_id}><span>{chapter.title}</span><strong>{entry.done_count} of {entry.participants}</strong></li> : null
                })}</ul>
                : <p className="muted">Anonymous totals unlock after at least {classProgress.required} classmates opt in. The current number of participants is hidden.</p>)}
              <button type="button" className="quiet" disabled={classProgressBusy || offline} onClick={() => void loadClassProgress()}>{classProgressBusy ? 'Loading…' : 'Refresh class totals'}</button>
            </div>
          </details>

          <div className="course-grid" aria-label="Your courses">
            {courses.map((course) => {
              const expanded = openCourse === course.id
              const courseProgress = percent(course.chapters)
              const plan = examPlan(course)
              return (
                <Fragment key={course.id}>
                  <button
                    type="button"
                    className={expanded ? 'tile open' : 'tile'}
                    aria-label={`${course.name}: ${courseProgress}% complete, ${course.credit_hours} credit hours`}
                    aria-expanded={expanded}
                    onClick={() => setOpenCourse(expanded ? '' : course.id)}
                  >
                    <strong>{course.name}</strong><span className="pct">{courseProgress}%</span>
                    <progress max={100} value={courseProgress} aria-label={`${course.name} completion`} />
                    <small>{course.credit_hours} credit hours</small>
                    {plan && <span className="exam-summary"><strong>{plan.title}</strong><small>{plan.detail}</small></span>}
                  </button>
                  {expanded && (
                    <article className="panel" aria-label={`${course.name} details`}>
                      <h3>{course.name}</h3>
                      {course.resource_url && <a className="resource-link" href={course.resource_url} target="_blank" rel="noreferrer">Course resources <span aria-hidden="true">↗</span></a>}
                      <form className="exam-editor" onSubmit={(event) => void saveExamDate(course, event)}>
                        <label htmlFor={`exam-date-${course.id}`}>My exam date</label>
                        <p className="muted">This date and study plan are private to your account.</p>
                        <div className="exam-form-row">
                          <input id={`exam-date-${course.id}`} type="date" value={examDrafts[course.id] ?? ''} onChange={(event) => setExamDrafts((current) => ({ ...current, [course.id]: event.target.value }))} />
                          <button type="submit" disabled={busy || !(examDrafts[course.id] ?? '')}>Save date</button>
                          <button type="button" className="quiet" disabled={busy || !course.exam_date} onClick={() => void clearExamDate(course)}>Clear date</button>
                        </div>
                        {plan && <div className="exam-plan" role="status"><strong>{plan.title}</strong><span>{plan.detail}</span></div>}
                      </form>
                      {!course.chapters.length && <p className="muted">No active chapters yet.</p>}
                      <ul className="chapter-list">
                        {course.chapters.map((chapter) => (
                          <li key={chapter.id} id={`chapter-${chapter.id}`} className={nextStudy?.chapter.id === chapter.id ? 'chapter-row next-chapter' : 'chapter-row'}>
                            {editingChapter === chapter.id ? (
                              <form className="chapter-edit" onSubmit={(event) => void saveChapter(chapter, event)}>
                                <label htmlFor={`chapter-title-${chapter.id}`}>Chapter title</label>
                                <input id={`chapter-title-${chapter.id}`} value={chapterTitle} onChange={(event) => setChapterTitle(event.target.value)} required />
                                <label htmlFor={`chapter-resource-${chapter.id}`}>Drive resource link</label>
                                <input id={`chapter-resource-${chapter.id}`} type="url" placeholder="https://drive.google.com/…" value={chapterResource} onChange={(event) => setChapterResource(event.target.value)} />
                                <div className="form-actions"><button type="submit" disabled={busy}>Save changes</button><button type="button" className="quiet" onClick={() => setEditingChapter('')}>Cancel</button></div>
                              </form>
                            ) : (
                              <>
                                <label className="chapter-check" htmlFor={`chapter-check-${chapter.id}`}>
                                  <input id={`chapter-check-${chapter.id}`} type="checkbox" checked={chapter.done} disabled={busy} onChange={() => void markChapter(chapter)} />
                                  <span>{chapter.title}{nextStudy?.chapter.id === chapter.id && <span className="sr-only">, recommended next chapter</span>}</span>
                                </label>
                                <div className="chapter-actions">
                                  {chapter.resource_url && <a className="resource-link" href={chapter.resource_url} target="_blank" rel="noreferrer">Resource <span aria-hidden="true">↗</span></a>}
                                  <button type="button" className="quiet" aria-expanded={noteChapter === chapter.id} onClick={() => setNoteChapter(noteChapter === chapter.id ? '' : chapter.id)}>Notes{chapter.notes > 0 ? ` · ${chapter.notes}` : ''}</button>
                                  {admin && <>
                                    <button type="button" className="quiet" onClick={() => { setEditingChapter(chapter.id); setChapterTitle(chapter.title); setChapterResource(chapter.resource_url ?? '') }}>Edit</button>
                                    <button type="button" className="quiet" disabled={busy} onClick={() => void archive('chapter', chapter.id, chapter.title)}>Archive</button>
                                  </>}
                                </div>
                                {noteChapter === chapter.id && <ChapterNotes chapterId={chapter.id} onChange={() => void load()} />}
                              </>
                            )}
                          </li>
                        ))}
                      </ul>

                      {admin && (
                        <>
                          <form className="chapter-add" onSubmit={(event) => { event.preventDefault(); void addChapters(course) }}>
                            <label htmlFor={`chapters-${course.id}`}>Add chapters, one per line</label>
                            <textarea id={`chapters-${course.id}`} rows={3} value={chapterDrafts[course.id] ?? ''} onChange={(event) => setChapterDrafts((current) => ({ ...current, [course.id]: event.target.value }))} />
                            <button type="submit" disabled={busy || !chapterDrafts[course.id]?.trim()}>Add chapters</button>
                          </form>
                          <details className="admin-editor">
                            <summary>Edit course details</summary>
                            <form key={`${course.id}-${course.name}-${course.credit_hours}-${course.resource_url ?? ''}`} onSubmit={(event) => void saveCourse(course, event)}>
                              <label htmlFor={`course-name-${course.id}`}>Course name</label>
                              <input id={`course-name-${course.id}`} name="name" defaultValue={course.name} required />
                              <label htmlFor={`course-credits-${course.id}`}>Credit hours</label>
                              <input id={`course-credits-${course.id}`} type="number" name="credit_hours" min={1} max={10} defaultValue={course.credit_hours} required />
                              <label htmlFor={`course-resource-${course.id}`}>Drive folder link</label>
                              <input id={`course-resource-${course.id}`} type="url" name="resource_url" placeholder="https://drive.google.com/…" defaultValue={course.resource_url ?? ''} />
                              <button type="submit" disabled={busy}>Save course</button>
                            </form>
                          </details>
                          <div className="catalog-actions">
                            <button type="button" className="quiet" disabled={busy} onClick={() => void archive('course', course.id, course.name)}>Archive course</button>
                            {course.canDelete && <button type="button" className="danger" disabled={busy} onClick={() => void deleteEmptyCourse(course)}>Delete unused course</button>}
                          </div>
                          {!course.canDelete && <small className="muted">This course has progress or notes, so it can be archived but not permanently deleted.</small>}
                        </>
                      )}
                    </article>
                  )}
                </Fragment>
              )
            })}
          </div>

          {admin && (
            <form className="add-course" onSubmit={(event) => void addCourse(event)}>
              <h3>Add a course</h3>
              <label htmlFor="course-name">Course name</label>
              <input id="course-name" value={courseName} onChange={(event) => setCourseName(event.target.value)} required />
              <label htmlFor="course-credits">Credit hours</label>
              <input id="course-credits" type="number" min={1} max={10} value={credits} onChange={(event) => setCredits(Number(event.target.value))} required />
              <button type="submit" disabled={busy || !courseName.trim()}>Add course</button>
            </form>
          )}
        </>
      )}
    </section>
  )
}
