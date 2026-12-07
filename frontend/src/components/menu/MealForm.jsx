import { useState } from 'react'
import { ImagePlus, Save, Trash2, Upload, UtensilsCrossed, X } from 'lucide-react'
import Button from '../ui/Button'
import { Alert } from '../ui/Feedback'
import MealImage from './MealImage'
import { MAX_GALLERY_PHOTOS, categories, getMealErrors, isValidImageUrl } from '../../utils/menu'
import { uploadMealPhoto } from '../../menuApi'
import './MealGalleryField.css'
export default function MealForm({ meal, onSave, onCancel, saving, error, blocked }) {
  const [name, setName] = useState(meal?.name || '')
  const [description, setDescription] = useState(meal?.description || '')
  const [price, setPrice] = useState(meal ? String(meal.price) : '')
  const [available, setAvailable] = useState(meal?.available ?? true)
  const [imageUrl, setImageUrl] = useState(meal?.imageUrl || '')
  const [category, setCategory] = useState(meal?.category || 'rice_meals')
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [galleryUrls, setGalleryUrls] = useState(meal?.galleryUrls || [])
  const [galleryUploading, setGalleryUploading] = useState(false)
  const [galleryError, setGalleryError] = useState('')
  const [errors, setErrors] = useState({})
  let previewUrl = ''
  if (isValidImageUrl(imageUrl.trim())) {
    previewUrl = imageUrl.trim()
  }
  async function handlePhotoChange(event) {
    const file = event.target.files[0]
    event.target.value = ''

    if (!file) {
      return
    }

    setUploadError('')
    setUploading(true)

    try {
      const link = await uploadMealPhoto(file)
      setImageUrl(link)
    } catch (requestError) {
      setUploadError(requestError.message)
    } finally {
      setUploading(false)
    }
  }
  // Extra photos for the customer's swipe gallery. Several files can be picked at once.
  async function handleGalleryChange(event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''

    if (files.length === 0) {
      return
    }

    const room = MAX_GALLERY_PHOTOS - galleryUrls.length
    const chosen = files.slice(0, room)

    setGalleryError(
      files.length > room ? `Only ${MAX_GALLERY_PHOTOS} extra photos are allowed, so some were skipped.` : '',
    )
    setGalleryUploading(true)

    try {
      for (const file of chosen) {
        const link = await uploadMealPhoto(file)
        setGalleryUrls((current) => [...current, link].slice(0, MAX_GALLERY_PHOTOS))
      }
    } catch (requestError) {
      setGalleryError(requestError.message)
    } finally {
      setGalleryUploading(false)
    }
  }

  function removeGalleryPhoto(index) {
    setGalleryUrls((current) => current.filter((_, position) => position !== index))
    setGalleryError('')
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (saving || blocked || uploading || galleryUploading) {
      return
    }

    const values = { name, description, price, available, imageUrl, category, galleryUrls }
    const validationErrors = getMealErrors(values)
    setErrors(validationErrors)

    if (Object.keys(validationErrors).length > 0) {
      return
    }

    onSave(values)
  }
  return (
    <section className="meal-form-panel staff-meal-form-panel" aria-labelledby="meal-form-heading">
      <div className="staff-meal-form-head">
        <div>
          <h2 id="meal-form-heading">
            {meal ? (
              <>
                Edit <span className="staff-heading-accent">meal</span>
              </>
            ) : (
              <>
                Add a <span className="staff-heading-accent">meal</span>
              </>
            )}
          </h2>
          <p>Enter the meal details students will see on the menu.</p>
        </div>
        <span className="staff-count-icon" aria-hidden="true">
          <UtensilsCrossed size={16} />
        </span>
      </div>
      <div className="staff-pass-divider" aria-hidden="true" />

      {error && <Alert error>{error}</Alert>}

      <form className="meal-form" onSubmit={handleSubmit} noValidate>
        <fieldset disabled={saving}>
          <div className="meal-form-field">
            <label htmlFor="meal-name">Meal name</label>
            <input
              id="meal-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
              autoFocus
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'meal-name-error' : undefined}
            />
            {errors.name && (
              <p id="meal-name-error" role="alert">
                {errors.name}
              </p>
            )}
          </div>

          <div className="meal-form-field">
            <label htmlFor="meal-description">Description (optional)</label>
            <textarea
              id="meal-description"
              value={description}
              rows={3}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="meal-form-grid">
            <div className="meal-form-field">
              <label htmlFor="meal-price">Price (₱)</label>
              <input
                id="meal-price"
                type="text"
                inputMode="decimal"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="0.00"
                required
                aria-invalid={Boolean(errors.price)}
                aria-describedby={errors.price ? 'meal-price-error' : undefined}
              />
              {errors.price && (
                <p id="meal-price-error" role="alert">
                  {errors.price}
                </p>
              )}
            </div>

            <div className="meal-form-field">
              <label htmlFor="meal-category">Category</label>
              <select
                id="meal-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {categories.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="meal-form-field">
            <span className="meal-form-label">Photo (optional)</span>
            <div className="meal-photo-upload">
              <label className="app-button app-button--secondary meal-photo-button">
                <Upload size={15} aria-hidden="true" />
                <span>{uploading ? 'Uploading...' : 'Upload photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handlePhotoChange}
                />
              </label>
              <span className="meal-form-help">JPG, PNG or WebP, up to 2 MB.</span>
            </div>
            {uploadError && <p role="alert">{uploadError}</p>}
          </div>

          <div className="meal-form-field">
            <label htmlFor="meal-image-url">Or paste an image link (optional)</label>
            <input
              id="meal-image-url"
              type="url"
              value={imageUrl}
              onChange={(event) => setImageUrl(event.target.value)}
              placeholder="https://example.com/chicken-adobo.jpg"
              maxLength={500}
              aria-invalid={Boolean(errors.imageUrl)}
              aria-describedby={
                errors.imageUrl ? 'meal-image-url-error meal-image-url-help' : 'meal-image-url-help'
              }
            />
            <span id="meal-image-url-help" className="meal-form-help">
              Uploading a photo fills in this link for you. Leave it blank to show a placeholder.
            </span>
            {errors.imageUrl && (
              <p id="meal-image-url-error" role="alert">
                {errors.imageUrl}
              </p>
            )}
            <div className="meal-image-preview">
              <MealImage src={previewUrl} alt={`Preview of ${name.trim() || 'the meal'}`} />
            </div>
          </div>

          <div className="meal-form-field">
            <span className="meal-form-label" id="meal-gallery-label">
              More photos (optional)
            </span>
            <span className="meal-form-help" id="meal-gallery-help">
              Customers can swipe through these after the main photo. Up to {MAX_GALLERY_PHOTOS},
              JPG, PNG or WebP, 2 MB each.
            </span>
            <ul className="meal-gallery-list" aria-labelledby="meal-gallery-label">
              {galleryUrls.map((url, index) => (
                <li key={`${url}-${index}`} className="meal-gallery-thumb">
                  <MealImage src={url} alt={`Extra photo ${index + 1}`} small />
                  <button
                    type="button"
                    className="meal-gallery-remove"
                    aria-label={`Remove extra photo ${index + 1}`}
                    onClick={() => removeGalleryPhoto(index)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
              {galleryUrls.length < MAX_GALLERY_PHOTOS && (
                <li>
                  <label className="meal-gallery-add">
                    <ImagePlus size={20} aria-hidden="true" />
                    <span>{galleryUploading ? 'Uploading...' : 'Add photos'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="sr-only"
                      disabled={galleryUploading}
                      aria-describedby="meal-gallery-help"
                      onChange={handleGalleryChange}
                    />
                  </label>
                </li>
              )}
            </ul>
            {(galleryError || errors.galleryUrls) && (
              <p role="alert">{galleryError || errors.galleryUrls}</p>
            )}
          </div>

          <label className="meal-available-field">
            <input
              type="checkbox"
              checked={available}
              onChange={(event) => setAvailable(event.target.checked)}
            />
            Available for students to order
          </label>

          <div className="staff-menu-actions">
            <Button type="submit" disabled={saving || blocked || uploading || galleryUploading}>
              <Save size={15} aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save meal'}</span>
            </Button>
            <Button variant="secondary" onClick={onCancel} disabled={saving}>
              <X size={15} aria-hidden="true" />
              <span>Cancel</span>
            </Button>
          </div>
        </fieldset>
      </form>
    </section>
  )
}
