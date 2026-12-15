export type PendingChapterProgress = {
  chapter_id: string
  done: boolean
  study_date?: string
}

export type OfflineGroupSnapshot = {
  groups: Array<Record<string, unknown>>
  groupId: string
  courses: Array<Record<string, unknown>>
  archived: Array<Record<string, unknown>>
  admin: boolean
  streak: number
  studyDays: string[]
  savedAt: number
}

const snapshotKey = (userId: string, groupId: string) => `studysync:offline:${userId}:${groupId}`
const indexKey = (userId: string) => `studysync:offline-groups:${userId}`
const queueKey = (userId: string) => `studysync:pending-progress:${userId}`

export function saveOfflineSnapshot(userId: string, snapshot: OfflineGroupSnapshot) {
  try {
    localStorage.setItem(snapshotKey(userId, snapshot.groupId), JSON.stringify(snapshot))
    localStorage.setItem(indexKey(userId), JSON.stringify({ groups: snapshot.groups, lastGroupId: snapshot.groupId }))
  } catch {
    // Offline mode is best-effort if browser storage is disabled or full.
  }
}

export function readOfflineSnapshot(userId: string, preferredGroupId = '') {
  try {
    const index = JSON.parse(localStorage.getItem(indexKey(userId)) ?? '{}') as {
      groups?: Array<Record<string, unknown>>
      lastGroupId?: string
    }
    const groups = index.groups ?? []
    const groupId = preferredGroupId || index.lastGroupId || String(groups[0]?.id ?? '')
    const raw = groupId ? localStorage.getItem(snapshotKey(userId, groupId)) : null
    if (!raw) return null
    const snapshot = JSON.parse(raw) as OfflineGroupSnapshot
    return { ...snapshot, groups }
  } catch {
    return null
  }
}

export function readPendingProgress(userId: string): PendingChapterProgress[] {
  try {
    return JSON.parse(localStorage.getItem(queueKey(userId)) ?? '[]') as PendingChapterProgress[]
  } catch {
    return []
  }
}

export function queueChapterProgress(
  userId: string,
  chapterId: string,
  done: boolean,
  studyDate?: string,
) {
  const pending = readPendingProgress(userId)
  const previous = pending.find((item) => item.chapter_id === chapterId)
  const next = pending.filter((item) => item.chapter_id !== chapterId)
  next.push({
    chapter_id: chapterId,
    done,
    study_date: studyDate ?? previous?.study_date,
  })
  try {
    localStorage.setItem(queueKey(userId), JSON.stringify(next))
  } catch {
    // The UI still updates in memory, but cannot promise persistence if storage is full.
  }
  return next.length
}

export function savePendingProgress(userId: string, pending: PendingChapterProgress[]) {
  try {
    if (pending.length) localStorage.setItem(queueKey(userId), JSON.stringify(pending))
    else localStorage.removeItem(queueKey(userId))
  } catch {
    // Keep the in-memory state usable when local storage is unavailable.
  }
}
