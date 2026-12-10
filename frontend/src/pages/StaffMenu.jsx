import { useEffect, useRef, useState } from 'react'
import { Ban, CheckCircle2, Heart, Pencil, Plus, RefreshCw, Star, Trash2 } from 'lucide-react'
import Button from '../components/ui/Button'
import ConfirmModal from '../components/ui/ConfirmModal'
import { Alert, Loading } from '../components/ui/Feedback'
import Pagination from '../components/ui/Pagination'
import MealForm from '../components/menu/MealForm'
import MealImage from '../components/menu/MealImage'
import { deleteMeal, getMenu, notifyMenuChanged, saveMeal } from '../menuApi'
import { setMealFeatured } from '../requestApi'
import { formatMoney } from '../utils/orders'
import { getCategoryLabel } from '../utils/menu'
import './StaffMenu.css'
const STAFF_MENU_PAGE_SIZE = 8

export default function StaffMenu() {
  const [meals, setMeals] = useState([])
  const [page, setPage] = useState(1)
  const tableTopRef = useRef(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [showForm, setShowForm] = useState(false)
  const [editingMeal, setEditingMeal] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savingId, setSavingId] = useState(null)
  const [deletingId, setDeletingId] = useState(null)
  const [pendingDeleteMeal, setPendingDeleteMeal] = useState(null)
  const [featuringId, setFeaturingId] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [message, setMessage] = useState('')
  const [saveStatusUnknown, setSaveStatusUnknown] = useState(false)
  const submitting = useRef(false)
  useEffect(() => {
    const controller = new AbortController()
    async function loadMenu() {
      setLoading(true)
      setError('')

      try {
        const data = await getMenu(controller.signal)

        if (!controller.signal.aborted) {
          setMeals(data)
          setSaveStatusUnknown(false)
          setSaveError('')
        }
      } catch (requestError) {
        if (!controller.signal.aborted) {
          setError(requestError.message || 'Unable to load the menu.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }

    loadMenu()
    return () => controller.abort()
  }, [reload])
  function openForm(meal = null) {
    setEditingMeal(meal)
    setSaveError('')
    setMessage('')
    setShowForm(true)
  }
  function closeForm() {
    setShowForm(false)
    setEditingMeal(null)
    if (!saveStatusUnknown) {
      setSaveError('')
    }
  }
  async function handleSave(values, meal, changingAvailability = false) {
    if (submitting.current || saveStatusUnknown) {
      return
    }
    submitting.current = true
    setSaving(true)
    setSavingId(meal?.id ?? null)
    setSaveError('')
    setMessage('')

    try {
      const savedMeal = await saveMeal(values, meal?.id)

      setMeals((currentMeals) => {
        if (!meal) {
          return [...currentMeals, savedMeal]
        }

        return currentMeals.map((currentMeal) =>
          currentMeal.id === savedMeal.id ? savedMeal : currentMeal,
        )
      })

      if (changingAvailability) {
        setMessage(`${savedMeal.name} is now ${savedMeal.available ? 'available' : 'unavailable'}.`)
      } else {
        setMessage(`${savedMeal.name} ${meal ? 'updated' : 'added to the menu'}.`)
        closeForm()
      }

      notifyMenuChanged()
    } catch (requestError) {
      setSaveError(requestError.message || 'Unable to save the meal.')
      setSaveStatusUnknown(Boolean(requestError.saveStatusUnknown))
    } finally {
      submitting.current = false
      setSaving(false)
      setSavingId(null)
    }
  }
  function handleDelete(meal) {
    if (submitting.current || saveStatusUnknown) {
      return
    }
    setPendingDeleteMeal(meal)
  }

  async function confirmDeleteMeal() {
    if (!pendingDeleteMeal || submitting.current || saveStatusUnknown) {
      return
    }
    const meal = pendingDeleteMeal

    submitting.current = true
    setDeletingId(meal.id)
    setSaveError('')
    setMessage('')

    try {
      await deleteMeal(meal.id)

      setMeals((currentMeals) => currentMeals.filter((currentMeal) => currentMeal.id !== meal.id))
      setPendingDeleteMeal(null)
      setMessage(`${meal.name} was deleted from the menu.`)
      notifyMenuChanged()
    } catch (requestError) {
      setPendingDeleteMeal(null)
      setSaveError(requestError.message || 'Unable to delete the meal.')
      setSaveStatusUnknown(Boolean(requestError.saveStatusUnknown))
    } finally {
      submitting.current = false
      setDeletingId(null)
    }
  }
  async function handleFeatured(meal) {
    if (submitting.current || saveStatusUnknown) {
      return
    }
    submitting.current = true
    setFeaturingId(meal.id)
    setSaveError('')
    setMessage('')

    try {
      await setMealFeatured(meal.id, !meal.featured)

      setMeals((currentMeals) =>
        currentMeals.map((currentMeal) =>
          currentMeal.id === meal.id ? { ...currentMeal, featured: !meal.featured } : currentMeal,
        ),
      )
      setMessage(
        meal.featured
          ? `${meal.name} is no longer featured.`
          : `${meal.name} is now featured on the menu.`,
      )
      notifyMenuChanged()
    } catch (requestError) {
      setSaveError(requestError.message || 'Unable to update the featured meal.')
    } finally {
      submitting.current = false
      setFeaturingId(null)
    }
  }
  const busy = saving || deletingId !== null || featuringId !== null
  const controlsDisabled = busy || loading || saveStatusUnknown
  const totalMenuPages = Math.max(1, Math.ceil(meals.length / STAFF_MENU_PAGE_SIZE))
  const safePage = Math.min(page, totalMenuPages)
  const pagedMeals = meals.slice(
    (safePage - 1) * STAFF_MENU_PAGE_SIZE,
    safePage * STAFF_MENU_PAGE_SIZE,
  )
  const groupedMeals = pagedMeals.reduce((groups, meal) => {
    const categoryKey = meal.category || 'other'
    const existing = groups.find(([key]) => key === categoryKey)
    if (existing) {
      existing[1].push(meal)
    } else {
      groups.push([categoryKey, [meal]])
    }
    return groups
  }, [])
  return (
    <main className="student-page staff-page staff-menu-page">
      <div className="page-intro staff-page-intro">
        <div>
          <h1>
            Menu <span className="staff-heading-accent">management</span>
          </h1>
          <p>Add meals, update prices, and choose what students can order.</p>
        </div>
        <div className="staff-menu-actions">
          <Button
            variant="secondary"
            disabled={loading || busy}
            onClick={() => setReload(reload + 1)}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Refresh menu</span>
          </Button>
          <Button disabled={controlsDisabled || showForm} onClick={() => openForm()}>
            <Plus size={16} aria-hidden="true" />
            <span>Add a meal</span>
          </Button>
        </div>
      </div>
      {message && <Alert>{message}</Alert>}
      {!showForm && saveError && <Alert error>{saveError}</Alert>}

      {showForm && (
        <MealForm
          key={editingMeal?.id ?? 'new'}
          meal={editingMeal}
          onSave={(values) => handleSave(values, editingMeal)}
          onCancel={closeForm}
          saving={saving}
          error={saveError}
          blocked={saveStatusUnknown || loading}
        />
      )}

      {loading && <Loading variant="rows" count={5}>Loading the menu...</Loading>}

      {!loading && error && (
        <Alert error>
          <p>{error}</p>
          <Button variant="secondary" onClick={() => setReload(reload + 1)}>
            <RefreshCw size={15} aria-hidden="true" />
            <span>Try again</span>
          </Button>
        </Alert>
      )}

      {!loading && !error && meals.length === 0 && (
        <div className="student-empty staff-menu-empty">
          <svg
            className="staff-empty-svg"
            viewBox="0 0 64 64"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 42h40" />
            <path d="M16 42a16 16 0 0 1 32 0" />
            <circle cx="32" cy="22" r="2.5" />
            <path d="M9 46h46" />
          </svg>
          <h2>No meals on the menu yet</h2>
          <p>Add your first meal so students can see what is available.</p>
        </div>
      )}

      {!loading && !error && meals.length > 0 && (
        <>
          <p className="staff-menu-note">
            Mark a meal unavailable when it is sold out. Featured meals show first on the customer
            menu and home page.
          </p>
          <div
            className="staff-menu-table-wrap"
            ref={tableTopRef}
            tabIndex={0}
            role="region"
            aria-label="Meal list"
          >
            <table className="staff-menu-table">
              <caption className="sr-only">Current cafeteria meals</caption>
              <thead>
                <tr>
                  <th scope="col">Meal</th>
                  <th scope="col">Price</th>
                  <th scope="col">Availability</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              {groupedMeals.map(([categoryKey, categoryMeals]) => (
                <tbody key={categoryKey}>
                  <tr className="staff-menu-category-row">
                    <th colSpan={4} scope="colgroup">
                      <div className="staff-menu-category-heading">
                        <span>{getCategoryLabel(categoryKey)}</span>
                        <span className="staff-menu-category-rule" aria-hidden="true" />
                      </div>
                    </th>
                  </tr>
                  {categoryMeals.map((meal) => (
                    <tr
                      key={meal.id}
                      className={meal.available ? undefined : 'staff-menu-row--unavailable'}
                    >
                      <th scope="row">
                        <div className="staff-meal-cell">
                          <MealImage src={meal.imageUrl} alt={`Photo of ${meal.name}`} small />
                          <div className="staff-meal-meta">
                            <div className="staff-meal-title-row">
                              <span className="staff-meal-name">{meal.name}</span>
                              <span className="staff-meal-leader" aria-hidden="true" />
                            </div>
                            <span className="meal-category">{getCategoryLabel(meal.category)}</span>
                            <p>{meal.description || 'No description added.'}</p>
                          </div>
                        </div>
                      </th>
                      <td className="staff-meal-price">{formatMoney(meal.price)}</td>
                      <td>
                        <div className="menu-card-tags">
                          <span
                            className={meal.available ? 'meal-availability' : 'staff-unavailable'}
                          >
                            {meal.available ? (
                              <CheckCircle2 size={13} aria-hidden="true" />
                            ) : (
                              <Ban size={13} aria-hidden="true" />
                            )}
                            <span>{meal.available ? 'Available' : 'Unavailable'}</span>
                          </span>
                          {meal.featured && (
                            <span className="featured-badge">
                              <Heart size={12} aria-hidden="true" />
                              <span>Featured</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="staff-menu-actions staff-menu-row-actions">
                          <Button
                            variant="secondary"
                            disabled={controlsDisabled || showForm}
                            aria-label={`Edit ${meal.name}`}
                            onClick={() => openForm(meal)}
                          >
                            <Pencil size={14} aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={controlsDisabled || showForm}
                            aria-label={`Mark ${meal.name} ${meal.available ? 'unavailable' : 'available'}`}
                            onClick={() =>
                              handleSave({ ...meal, available: !meal.available }, meal, true)
                            }
                          >
                            {meal.available ? (
                              <Ban size={14} aria-hidden="true" />
                            ) : (
                              <CheckCircle2 size={14} aria-hidden="true" />
                            )}
                            <span>
                              {saving && savingId === meal.id
                                ? 'Saving...'
                                : `Mark ${meal.available ? 'unavailable' : 'available'}`}
                            </span>
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={controlsDisabled || showForm}
                            aria-label={
                              meal.featured
                                ? `Remove ${meal.name} from featured`
                                : `Feature ${meal.name}`
                            }
                            onClick={() => handleFeatured(meal)}
                          >
                            <Star size={14} aria-hidden="true" />
                            <span>
                              {featuringId === meal.id
                                ? 'Saving...'
                                : meal.featured
                                  ? 'Unfeature'
                                  : 'Feature'}
                            </span>
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={controlsDisabled || showForm}
                            aria-label={`Delete ${meal.name}`}
                            onClick={() => handleDelete(meal)}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                            <span>{deletingId === meal.id ? 'Deleting...' : 'Delete'}</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
          <Pagination
            currentPage={safePage}
            totalItems={meals.length}
            pageSize={STAFF_MENU_PAGE_SIZE}
            onPageChange={setPage}
            itemLabel="meals"
            scrollTargetRef={tableTopRef}
          />
        </>
      )}

      <ConfirmModal
        open={Boolean(pendingDeleteMeal)}
        eyebrow="Menu management"
        title={`Delete ${pendingDeleteMeal?.name || 'this meal'}?`}
        message="This meal will be permanently removed from the cafeteria menu. This action cannot be undone."
        confirmLabel="Delete meal"
        cancelLabel="Cancel"
        tone="danger"
        icon="trash"
        busy={Boolean(deletingId)}
        onConfirm={confirmDeleteMeal}
        onCancel={() => setPendingDeleteMeal(null)}
      />
    </main>
  )
}
