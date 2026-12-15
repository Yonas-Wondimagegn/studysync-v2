import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'

type TemplateChapter = { id: string; title: string; position: number }
type CourseTemplate = {
  id: string
  name: string
  credit_hours: number
  description: string
  template_chapters: TemplateChapter[]
}

type Props = {
  available: boolean
  setupError: string
  importedTemplateIds: Set<string>
  onImported: () => Promise<void>
  onRetry: () => Promise<void>
}

export default function CourseLibrary({
  available,
  setupError,
  importedTemplateIds,
  onImported,
  onRetry,
}: Props) {
  const [templates, setTemplates] = useState<CourseTemplate[]>([])
  const [loading, setLoading] = useState(available)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busyId, setBusyId] = useState('')

  async function load(showLoading = false) {
    if (showLoading) {
      setLoading(true)
      setError('')
    }
    try {
      const { data, error: queryError } = await supabase
        .from('course_templates')
        .select('id, name, credit_hours, description, template_chapters(id, title, position)')
        .eq('published', true)
        .order('created_at', { ascending: false })

      if (queryError) throw queryError
      setTemplates((data ?? []) as CourseTemplate[])
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the course library.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (available) void Promise.resolve().then(() => load())
  }, [available])

  async function importCourse(template: CourseTemplate) {
    setBusyId(template.id)
    setError('')
    setStatus('')
    try {
      const { error: importError } = await supabase.rpc('import_course_template', {
        p_template_id: template.id,
      })
      if (importError) throw importError
      await onImported()
      setStatus(`${template.name} added to My Courses. Your progress starts at 0%.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `Could not import ${template.name}.`)
    } finally {
      setBusyId('')
    }
  }

  return (
    <section className="library" aria-labelledby="library-heading">
      <div className="library-heading">
        <div>
          <h3 id="library-heading">Shared course outlines</h3>
          <p>Browse outlines shared by signed-in students, then track your own progress in My Courses.</p>
          <p className="muted">Imports are private copies. Your progress stays yours if the outline changes later.</p>
        </div>
        <button
          type="button"
          className="quiet"
          onClick={() => void (available ? load(true) : onRetry())}
          disabled={available && loading}
        >
          {available ? (loading ? 'Refreshing…' : 'Refresh library') : 'Check setup again'}
        </button>
      </div>

      {!available ? (
        <div className="empty-state">
          <h3>One database update needed</h3>
          <p>
            Run <code>supabase/migrations/20261216_course_library.sql</code> once in your
            Supabase SQL Editor, then reload this page to publish and import outlines.
          </p>
          {setupError && <details><summary>Setup detail</summary><p>{setupError}</p></details>}
        </div>
      ) : null}

      {available && error && <p className="feedback error" role="alert">{error}</p>}
      {available && status && <p className="feedback success" role="status" aria-live="polite">{status}</p>}

      {available && (loading ? (
        <p role="status">Loading shared outlines…</p>
      ) : templates.length === 0 ? (
        <div className="empty-state">
          <h3>No shared outlines yet</h3>
          <p>Publish a course from My Courses and it will appear here for other students.</p>
        </div>
      ) : (
        <div className="library-list">
          {templates.map((template) => {
            const chapters = [...template.template_chapters].sort(
              (first, second) => first.position - second.position,
            )
            const alreadyImported = importedTemplateIds.has(template.id)
            return (
              <article className="library-card" key={template.id}>
                <div className="library-card-copy">
                  <h4>{template.name}</h4>
                  <p className="muted">
                    {template.credit_hours} credit hours · {chapters.length} chapters
                  </p>
                  {template.description && <p>{template.description}</p>}
                </div>
                <details className="outline-preview">
                  <summary>Preview chapters</summary>
                  {chapters.length ? (
                    <ol>
                      {chapters.map((chapter) => <li key={chapter.id}>{chapter.title}</li>)}
                    </ol>
                  ) : (
                    <p>This outline has no chapters yet.</p>
                  )}
                </details>
                <button
                  type="button"
                  onClick={() => void importCourse(template)}
                  disabled={alreadyImported || busyId !== ''}
                >
                  {busyId === template.id
                    ? 'Importing…'
                    : alreadyImported
                      ? 'Already in My Courses'
                      : 'Add to My Courses'}
                </button>
              </article>
            )
          })}
        </div>
      ))}
    </section>
  )
}
