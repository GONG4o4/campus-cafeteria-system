import { useEffect, useState } from 'react'
import { loadIssuePhoto } from '../../requestApi'

// Shows the private photos of a report. Each photo is loaded with the login
// token (there is no public link) and removed from memory when hidden.
export default function IssuePhotos({ issueId, photoIds }) {
  const [urls, setUrls] = useState({})
  const [failed, setFailed] = useState(false)
  const key = photoIds.join(',')

  useEffect(() => {
    if (!key) return undefined

    let active = true
    const created = []

    async function load() {
      const next = {}
      for (const photoId of key.split(',').map(Number)) {
        try {
          const url = await loadIssuePhoto(issueId, photoId)
          created.push(url)
          next[photoId] = url
        } catch {
          if (active) setFailed(true)
        }
      }
      if (active) setUrls(next)
    }

    load()

    return () => {
      active = false
      created.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [issueId, key])

  if (photoIds.length === 0) return null

  return (
    <div className="issue-photos">
      {photoIds.map((photoId, index) =>
        urls[photoId] ? (
          <a key={photoId} href={urls[photoId]} target="_blank" rel="noreferrer">
            <img src={urls[photoId]} alt={`Photo ${index + 1} sent with the report`} />
          </a>
        ) : (
          <span key={photoId} className="issue-photo-placeholder">Photo {index + 1}</span>
        ),
      )}
      {failed && <span className="issue-photo-error">Some photos could not be loaded.</span>}
    </div>
  )
}
