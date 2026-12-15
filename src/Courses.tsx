import { Fragment, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import CourseLibrary from './CourseLibrary'
import { supabase } from './lib/supabase'

type Chapter = { id: string; title: string; done: boolean; position: number }
type Course = {
  id: string
  name: string
  credit_hours: number
  source_template_id: string | null
  chapters: Chapter[]
}
type OwnTemplate = { id: string; source_course_id: string | null; published: boolean }

const percent = (chapters: Chapter[]) =>
  chapters.length
    ? Math.round((chapters.filter((chapter) => chapter.done).length / chapters.length) * 100)
    : 0

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([])
  const [templatesByCourse, setTemplatesByCourse] = useState<Record<string, OwnTemplate>>({})
  const [libraryAvailable, setLibraryAvailable] = useState(false)
  const [libraryError, setLibraryError] = useState('')
  const [view, setView] = useState<'courses' | 'library'>('courses')
  const [name, setName] = useState('')
  const [credits, setCredits] = useState(3)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [confirmId, setConfirmId] = useState('')
  const [openId, setOpenId] = useState('')
  const [editingId, setEditingId] = useState('')
  const [editingTitle, setEditingTitle] = useState('')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  async function load(showLoading = false) {
    if (showLoading) {
      setLoading(true)
      setError('')
      setLibraryError('')
    }
    let coursesLoaded = false
    try {
      const { data, error: queryError } = await supabase
        .from('courses')
        .select('id, name, credit_hours, chapters(id, title, done, position)')
        .order('created_at')
        .order('position', { referencedTable: 'chapters' })

      if (queryError) throw queryError
      const loadedCourses = (data ?? []) as Course[]
      setCourses(loadedCourses)
      coursesLoaded = true
      const { data: importedRows, error: importedError } = await supabase
        .from('courses')
        .select('id, source_template_id')
      if (importedError) throw importedError
      const importedIds = new Map(
        (importedRows ?? []).map((row) => [row.id, row.source_template_id]),
      )
      setCourses(
        loadedCourses.map((course) => ({
          ...course,
          source_template_id: importedIds.get(course.id) ?? null,
        })),
      )

      const { data: userResult, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      if (!userResult.user) throw new Error('Please sign in again to load your courses.')
      const { data: templateRows, error: templateError } = await supabase
        .from('course_templates')
        .select('id, source_course_id, published')
        .eq('author_id', userResult.user.id)
      if (templateError) throw templateError

      setLibraryAvailable(true)
      setLibraryError('')
      setError('')
      setTemplatesByCourse(
        Object.fromEntries(
          (templateRows ?? [])
            .filter((template) => template.source_course_id)
            .map((template) => [template.source_course_id, template as OwnTemplate]),
        ),
      )
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Could not load your courses. Please try again.'
      if (coursesLoaded) {
        setLibraryAvailable(false)
        setLibraryError(message)
      } else {
        setError(message)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => load())
  }, [])

  async function run(
    change: PromiseLike<{ error: { message: string } | null }>,
    successMessage: string,
  ) {
    setSaving(true)
    setError('')
    setStatus('')
    try {
      const { error: changeError } = await change
      if (changeError) throw changeError
      await load()
      setStatus(successMessage)
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That change could not be saved. Please try again.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function addCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return
    const addedName = name.trim()
    const ok = await run(
      supabase.from('courses').insert({ name: addedName, credit_hours: credits }),
      `${addedName} added.`,
    )
    if (ok) setName('')
  }

  async function addChapters(course: Course) {
    const titles = (drafts[course.id] ?? '')
      .split('\n')
      .map((title) => title.trim())
      .filter(Boolean)
    if (!titles.length) return
    const start = Math.max(-1, ...course.chapters.map((chapter) => chapter.position)) + 1
    const rows = titles.map((title, index) => ({
      course_id: course.id,
      title,
      position: start + index,
    }))
    const ok = await run(
      supabase.from('chapters').insert(rows),
      `${titles.length} chapter${titles.length === 1 ? '' : 's'} added to ${course.name}.`,
    )
    if (ok) setDrafts((current) => ({ ...current, [course.id]: '' }))
  }

  async function saveChapter(chapter: Chapter) {
    const title = editingTitle.trim()
    if (!title) return
    const ok = await run(
      supabase.from('chapters').update({ title }).eq('id', chapter.id),
      'Chapter renamed.',
    )
    if (ok) {
      setEditingId('')
      setEditingTitle('')
    }
  }

  async function publishCourse(course: Course) {
    setSaving(true)
    setError('')
    setStatus('')
    try {
      const { error: publishError } = await supabase.rpc('publish_course_to_library', {
        p_course_id: course.id,
      })
      if (publishError) throw publishError
      await load()
      setStatus(`${course.name} outline published to the shared library.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not publish ${course.name}.`)
    } finally {
      setSaving(false)
    }
  }

  const totalCredits = courses.reduce((sum, course) => sum + course.credit_hours, 0)
  const overall = totalCredits
    ? Math.round(
        courses.reduce(
          (sum, course) => sum + percent(course.chapters) * course.credit_hours,
          0,
        ) / totalCredits,
      )
    : 0
  const greeting = 'Welcome back'

  return (
    <section aria-labelledby="greeting">
      <h2 id="greeting">{greeting}</h2>
      <div className="overall">
        <div
          className="ring"
          role="img"
          aria-label={`Overall progress: ${overall}% across ${totalCredits} credit hours`}
          style={{ background: `conic-gradient(var(--accent) ${overall}%, var(--track) 0)` }}
        >
          <span aria-hidden="true">{overall}%</span>
        </div>
        <p>Overall progress across {totalCredits} credit hours</p>
      </div>

      <div className="view-toggle" role="group" aria-label="Course views">
        <button
          type="button"
          aria-pressed={view === 'courses'}
          onClick={() => setView('courses')}
        >
          My Courses
        </button>
        <button
          type="button"
          aria-pressed={view === 'library'}
          onClick={() => setView('library')}
        >
          Course Library
        </button>
      </div>

      <p className="feedback error" role="alert">{error}</p>
      <p className="feedback success" role="status" aria-live="polite">{status}</p>

      {view === 'library' ? (
        <CourseLibrary
          key={libraryAvailable ? 'library-ready' : 'library-setup'}
          available={libraryAvailable}
          setupError={libraryError}
          importedTemplateIds={new Set(courses.flatMap((course) =>
            course.source_template_id ? [course.source_template_id] : [],
          ))}
          onImported={() => load()}
          onRetry={() => load(true)}
        />
      ) : loading ? (
        <p role="status">Loading your courses…</p>
      ) : error && courses.length === 0 ? (
        <div className="empty-state">
          <h3>Couldn’t load your courses</h3>
          <p>Check your connection and try again.</p>
          <button type="button" onClick={() => void load(true)}>Try again</button>
        </div>
      ) : courses.length === 0 ? (
        <div className="empty-state">
          <h3>Start with your first course</h3>
          <p>Add a course below, then add its chapters to track what you’ve finished.</p>
          <p>Credit hours represent the course’s weight in your overall progress.</p>
        </div>
      ) : (
        <div className="grid">
          {courses.map((course) => {
            const open = openId === course.id
            const coursePercent = percent(course.chapters)
            return (
              <Fragment key={course.id}>
                <button
                  type="button"
                  className={open ? 'tile open' : 'tile'}
                  aria-label={`${course.name}: ${coursePercent}% complete, ${course.credit_hours} credit hours`}
                  aria-expanded={open}
                  onClick={() => {
                    setOpenId(open ? '' : course.id)
                    setConfirmId('')
                  }}
                >
                  <strong>{course.name}</strong>
                  <span className="pct">{coursePercent}%</span>
                  <progress
                    max={100}
                    value={coursePercent}
                    aria-label={`${course.name} completion`}
                    aria-valuetext={`${coursePercent}% complete`}
                  />
                  <small>{course.credit_hours} credit hours</small>
                </button>

                {open && (
                  <div className="panel" aria-label={`${course.name} details`}>
                    <h3>{course.name}</h3>
                    {!course.chapters.length && <p>No chapters yet. Add your first below.</p>}
                    <ul className="chapter-list">
                      {course.chapters.map((chapter) => (
                        <li key={chapter.id}>
                          {editingId === chapter.id ? (
                            <form
                              className="chapter-edit"
                              onSubmit={(event) => {
                                event.preventDefault()
                                void saveChapter(chapter)
                              }}
                            >
                              <label htmlFor={`edit-${chapter.id}`}>Chapter name</label>
                              <input
                                id={`edit-${chapter.id}`}
                                value={editingTitle}
                                onChange={(event) => setEditingTitle(event.target.value)}
                                required
                                autoFocus
                              />
                              <button type="submit" disabled={saving}>Save name</button>
                              <button
                                type="button"
                                className="quiet"
                                onClick={() => setEditingId('')}
                                disabled={saving}
                              >
                                Cancel
                              </button>
                            </form>
                          ) : (
                            <>
                              <label className="chapter-check">
                                <input
                                  type="checkbox"
                                  checked={chapter.done}
                                  disabled={saving}
                                  onChange={() =>
                                    void run(
                                      supabase
                                        .from('chapters')
                                        .update({ done: !chapter.done })
                                        .eq('id', chapter.id),
                                      `${chapter.title} marked ${chapter.done ? 'incomplete' : 'complete'}.`,
                                    )
                                  }
                                />
                                <span>{chapter.title}</span>
                              </label>
                              <div className="chapter-actions">
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() => {
                                    setEditingId(chapter.id)
                                    setEditingTitle(chapter.title)
                                  }}
                                  disabled={saving}
                                >
                                  Rename
                                </button>
                                <button
                                  type="button"
                                  className="quiet"
                                  onClick={() => {
                                    if (window.confirm(`Delete “${chapter.title}”?`)) {
                                      void run(
                                        supabase.from('chapters').delete().eq('id', chapter.id),
                                        'Chapter deleted.',
                                      )
                                    }
                                  }}
                                  disabled={saving}
                                >
                                  Delete
                                </button>
                              </div>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                    <label htmlFor={`new-chapters-${course.id}`}>
                      New chapters, one per line
                    </label>
                    <textarea
                      id={`new-chapters-${course.id}`}
                      rows={3}
                      placeholder="For example: Introduction to Biology"
                      value={drafts[course.id] ?? ''}
                      onChange={(event) =>
                        setDrafts((current) => ({ ...current, [course.id]: event.target.value }))
                      }
                      disabled={saving}
                    />
                    <button
                      type="button"
                      onClick={() => void addChapters(course)}
                      disabled={saving || !(drafts[course.id] ?? '').trim()}
                    >
                      Add chapters
                    </button>

                    {confirmId === course.id ? (
                      <div className="delete-confirm" role="group" aria-label={`Delete ${course.name}`}>
                        <p>Delete {course.name} and all its chapters? This cannot be undone.</p>
                        <button
                          type="button"
                          className="danger"
                          disabled={saving}
                          onClick={async () => {
                            const ok = await run(
                              supabase.from('courses').delete().eq('id', course.id),
                              `${course.name} deleted.`,
                            )
                            if (ok) {
                              setConfirmId('')
                              setOpenId('')
                            }
                          }}
                        >
                          Delete course
                        </button>
                        <button
                          type="button"
                          className="quiet"
                          onClick={() => setConfirmId('')}
                          disabled={saving}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="quiet"
                        onClick={() => setConfirmId(course.id)}
                        disabled={saving}
                      >
                        Delete course
                      </button>
                    )}
                    <div className="publish-actions">
                      <p className="muted">
                        Publishing makes this outline visible to signed-in students. Your progress stays private.
                      </p>
                      <button
                        type="button"
                        className="quiet"
                        onClick={() => void publishCourse(course)}
                        disabled={saving || !libraryAvailable}
                      >
                        {!libraryAvailable
                          ? 'Library setup needed'
                          : templatesByCourse[course.id]?.published
                          ? 'Update shared outline'
                          : 'Publish to library'}
                      </button>
                      {templatesByCourse[course.id]?.published && (
                        <button
                          type="button"
                          className="quiet"
                          disabled={saving}
                          onClick={() =>
                            void run(
                              supabase
                                .from('course_templates')
                                .update({ published: false })
                                .eq('id', templatesByCourse[course.id].id),
                              `${course.name} removed from the shared library.`,
                            )
                          }
                        >
                          Remove from library
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </Fragment>
            )
          })}
        </div>
      )}

      {view === 'courses' && (
        <form className="add-course" onSubmit={addCourse}>
          <label htmlFor="course-name">Course name</label>
          <input
            id="course-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            disabled={saving}
          />
          <label htmlFor="course-credits">Credit hours</label>
          <input
            id="course-credits"
            type="number"
            min={1}
            max={10}
            value={credits}
            onChange={(event) => setCredits(Number(event.target.value))}
            required
            disabled={saving}
          />
          <button type="submit" disabled={saving || !name.trim()}>
            {saving ? 'Saving…' : 'Add course'}
          </button>
        </form>
      )}
    </section>
  )
}
