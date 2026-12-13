import { Fragment, useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

type Chapter = { id: string; title: string; done: boolean; position: number }
type Course = { id: string; name: string; credit_hours: number; chapters: Chapter[] }

const percent = (chapters: Chapter[]) =>
  chapters.length
    ? Math.round((chapters.filter((c) => c.done).length / chapters.length) * 100)
    : 0

export default function Courses() {
  const [courses, setCourses] = useState<Course[]>([])
  const [name, setName] = useState('')
  const [credits, setCredits] = useState(3)
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [confirmId, setConfirmId] = useState('')
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState('')

  async function load() {
    const { data, error } = await supabase
      .from('courses')
      .select('id, name, credit_hours, chapters(id, title, done, position)')
      .order('created_at')
      .order('position', { referencedTable: 'chapters' })
    if (error) setError(error.message)
    else setCourses(data as Course[])
  }

  useEffect(() => {
    load()
  }, [])

  // Run any database change, show its error, then reload
  async function run(change: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await change
    setError(error?.message ?? '')
    await load()
    return !error
  }

  async function addCourse() {
    if (!name.trim()) return
    const ok = await run(
      supabase.from('courses').insert({ name: name.trim(), credit_hours: credits }),
    )
    if (ok) setName('')
  }

  // One chapter per line
  async function addChapters(course: Course) {
    const titles = (drafts[course.id] ?? '')
      .split('\n')
      .map((t) => t.trim())
      .filter(Boolean)
    if (!titles.length) return
    const start = Math.max(-1, ...course.chapters.map((c) => c.position)) + 1
    const rows = titles.map((title, i) => ({
      course_id: course.id,
      title,
      position: start + i,
    }))
    const ok = await run(supabase.from('chapters').insert(rows))
    if (ok) setDrafts((d) => ({ ...d, [course.id]: '' }))
  }

  const totalCredits = courses.reduce((sum, c) => sum + c.credit_hours, 0)
  const overall = totalCredits
    ? Math.round(
        courses.reduce((sum, c) => sum + percent(c.chapters) * c.credit_hours, 0) /
          totalCredits,
      )
    : 0

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <section>
      <h2>{greeting}</h2>
      <div className="overall">
        <div
          className="ring"
          style={{ background: `conic-gradient(var(--accent) ${overall}%, var(--track) 0)` }}
        >
          <span>{overall}%</span>
        </div>
        <p>Overall progress across {totalCredits} credit hours</p>
      </div>
      <p role="alert">{error}</p>

      <div className="grid">
        {courses.map((course) => {
          const open = openId === course.id
          return (
            <Fragment key={course.id}>
              <button
                className={open ? 'tile open' : 'tile'}
                aria-expanded={open}
                onClick={() => {
                  setOpenId(open ? '' : course.id)
                  setConfirmId('')
                }}
              >
                <strong>{course.name}</strong>
                <span className="pct">{percent(course.chapters)}%</span>
                <progress max={100} value={percent(course.chapters)} />
                <small>{course.credit_hours} credit hours</small>
              </button>

              {open && (
                <div className="panel">
                  <h3>{course.name}</h3>
                  {!course.chapters.length && <p>No chapters yet. Add your first below.</p>}
                  {course.chapters.map((chapter) => (
                    <label key={chapter.id}>
                      <input
                        type="checkbox"
                        checked={chapter.done}
                        onChange={() =>
                          run(
                            supabase
                              .from('chapters')
                              .update({ done: !chapter.done })
                              .eq('id', chapter.id),
                          )
                        }
                      />
                      {chapter.title}
                    </label>
                  ))}
                  <textarea
                    rows={3}
                    placeholder="New chapters, one per line"
                    aria-label={`New chapters for ${course.name}`}
                    value={drafts[course.id] ?? ''}
                    onChange={(e) =>
                      setDrafts((d) => ({ ...d, [course.id]: e.target.value }))
                    }
                  />
                  <button onClick={() => addChapters(course)}>Add chapters</button>
                  <button
                    className="quiet"
                    onClick={() =>
                      confirmId === course.id
                        ? run(supabase.from('courses').delete().eq('id', course.id))
                        : setConfirmId(course.id)
                    }
                  >
                    {confirmId === course.id ? 'Click again to delete' : 'Delete course'}
                  </button>
                </div>
              )}
            </Fragment>
          )
        })}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          addCourse()
        }}
      >
        <input
          placeholder="Course name"
          aria-label="Course name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          type="number"
          aria-label="Credit hours"
          min={1}
          max={10}
          value={credits}
          onChange={(e) => setCredits(Number(e.target.value))}
        />
        <button type="submit">Add course</button>
      </form>
    </section>
  )
}
