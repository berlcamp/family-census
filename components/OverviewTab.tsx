'use client'

import { district1, district2, isOwner } from '@/lib/constants'
import { useAppDispatch, useAppSelector } from '@/lib/redux/hook'
import { setLocation } from '@/lib/redux/locationSlice'
import { updateList } from '@/lib/redux/locationsSlice'
import { supabase } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import toast from 'react-hot-toast'
import LocationUsers from './LocationUsers'
import OverviewBarGraph from './OverviewBarGraph'
import OwnerMark from './OwnerMark'
import PurokManager from './PurokManager'
import { generateFamilyBySP } from './Printables/generateFamilyBySP'
import { generateFamilyBySPCong } from './Printables/generateFamilyBySPCong'
import { generateFamilyBySPD2 } from './Printables/generateFamilyBySPD2'
import { generateFamilyBySPGuide } from './Printables/generateFamilyBySPGuide'
import { generateFamilyBySPGuideD2 } from './Printables/generateFamilyBySPGuideD2'
import { generateFamilyBySPGuideOzamiz } from './Printables/generateFamilyBySPGuideOzamiz'
import { generateFamilyBySPOzamiz } from './Printables/generateFamilyBySPOzamiz'
import { generateFamilyBySPOzamizCong } from './Printables/generateFamilyBySPOzamizCong'
import { generateFamilyBySPOzamizProv } from './Printables/generateFamilyBySPOzamizProv'
import { generateFamilyPlain } from './Printables/generateFamilyPlain'
import { generatePayrollOzamiz } from './Printables/generatePayrollOzamiz'
import { Button } from './ui/button'

const COLORS = [
  'blue',
  'yellow',
  'orange',
  'brown',
  'pink',
  'red',
  'gray',
  'violet'
]

export const OverviewTab = () => {
  const location = useAppSelector((state) => state.location.selectedLocation)
  const user = useAppSelector((state) => state.user.user)
  // Downloadables: owner only.
  const owner = isOwner(user?.email)

  const [enableEdit, setEnableEdit] = useState(false)
  const [enablePurokEdit, setEnablePurokEdit] = useState(false)

  const [selectedColor, setSelectedColor] = useState(location?.color || 'gray')

  const [loading, setLoading] = useState(false)
  const [showSave, setShowSave] = useState(false)
  const [householdCount, setHouseholdCount] = useState<number>(0)
  const [loadingHouseholds, setLoadingHouseholds] = useState(false)

  const dispatch = useAppDispatch()

  // Fetch total households for current location
  useEffect(() => {
    if (!location?.id) return

    const fetchHouseholdCount = async () => {
      setLoadingHouseholds(true)
      const { count, error } = await supabase
        .from('households')
        .select('*', { count: 'exact', head: true })
        .eq('location_id', location.id)

      setLoadingHouseholds(false)

      if (error) {
        console.error('Error fetching household count:', error)
        setHouseholdCount(0)
      } else {
        setHouseholdCount(count || 0)
      }
    }

    fetchHouseholdCount()
  }, [location?.id])

  useEffect(() => {
    const loadSetting = async () => {
      if (!location?.address) return

      const { data, error } = await supabase
        .from('location_settings')
        .select('enable_edit, enable_purok_edit')
        .eq('address', location.address)
        .single()

      if (!error && data) {
        setEnableEdit(data.enable_edit)
        setEnablePurokEdit(data.enable_purok_edit)
      } else {
        // Default: editing disabled unless explicitly enabled
        setEnableEdit(false)
        setEnablePurokEdit(false)
      }
    }

    loadSetting()
  }, [location?.address])

  const handleSave = async () => {
    if (!location) return
    if (loading) return

    setLoading(true)

    const { data, error } = await supabase
      .from('locations')
      // Puroks are saved by PurokManager as they change.
      .update({ color: selectedColor })
      .eq('id', location.id)
      .select()
      .single()

    setLoading(false)

    if (error) {
      toast.error(error.message)
    } else {
      dispatch(updateList(data))
      dispatch(setLocation(data))
      toast.success('Successfully saved')
    }
  }

  // Update state if selected location changes
  useEffect(() => {
    setSelectedColor(location?.color || 'gray')
  }, [location])

  // Detect unsaved changes
  useEffect(() => {
    setShowSave(selectedColor !== (location?.color || 'gray'))
  }, [selectedColor, location])

  return (
    <div className="lg:grid grid-cols-3 min-h-screen">
      <div className="p-4 flex flex-col gap-4 lg:border-r h-full">
        {/* Warning if editing is disabled */}
        {/* {isDisabled && (
          <div className="bg-red-100 text-red-800 p-2 rounded text-sm mb-2">
            Editing purok is disabled as more than 20 households already added
          </div>
        )} */}
        {/* {!isDisabled && (
          <div className="bg-green-100 text-green-800 p-2 rounded text-sm mb-2">
            Editing purok will be disabled once households exceeds 20
          </div>
        )} */}

        {/* Color */}
        <div>
          <div className="text-sm mb-2">Color</div>
          <div className="flex flex-wrap gap-2">
            {COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={cn(
                  'w-10 h-10 rounded-full relative border-2',
                  selectedColor === color
                    ? 'border-black'
                    : 'border-transparent'
                )}
                style={{ backgroundColor: color }}
                onClick={() => setSelectedColor(color)}
                disabled={!enableEdit}
              >
                {selectedColor === color && (
                  <Check className="w-5 h-5 text-white absolute inset-0 m-auto" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Puroks: add / rename / delete (own setting: enable_purok_edit) */}
        {location && (
          <PurokManager location={location} canEdit={enablePurokEdit} />
        )}

        {showSave && enableEdit && (
          <div className="space-x-2 mt-4">
            <Button onClick={handleSave} disabled={loading}>
              {loading ? 'Saving...' : 'Save'}
            </Button>
          </div>
        )}
      </div>

      {/* Users Section */}
      <div className="col-span-2">
        <div
          className={`${owner ? '' : 'hidden'} p-4 w-full space-x-2 space-y-2`}
        >
          <OwnerMark />
          {/* {location?.name && location?.address && (
            <Button
              onClick={() =>
                downloadFamilyCompositionExcel(
                  location?.name,
                  location?.address
                )
              }
              variant="outline"
              size="xs"
            >
              Download Excel
            </Button>
          )} */}
          {/* {location?.name &&
            location?.address &&
            location?.address === 'OZAMIZ CITY' && (
              <Button
                onClick={() =>
                  generateFamilyCompositionPDF(
                    location?.name,
                    location?.address
                  )
                }
                variant="outline"
                size="xs"
              >
                Download Family Composition
              </Button>
            )} */}
          {owner && location?.name && location?.address && (
            <>
              {district1.includes(location.address) && (
                <>
                  <Button
                    onClick={() =>
                      generateFamilyBySP(location?.name, location?.address)
                    }
                    variant="outline"
                    size="xs"
                  >
                    AR (D1)
                  </Button>
                  <Button
                    onClick={() =>
                      generateFamilyBySPGuide(location?.name, location?.address)
                    }
                    variant="outline"
                    size="xs"
                  >
                    SP Guide (D1)
                  </Button>
                </>
              )}
              {district2.includes(location.address) && (
                <>
                  <Button
                    onClick={() =>
                      generateFamilyBySPD2(location?.name, location?.address)
                    }
                    variant="outline"
                    size="xs"
                  >
                    AR (D2 Province)
                  </Button>
                  {owner && (
                    <>
                      <Button
                        onClick={() =>
                          generateFamilyBySPOzamiz(
                            location?.name,
                            location?.address
                          )
                        }
                        variant="outline"
                        size="xs"
                      >
                        AR (Ozamiz)
                      </Button>
                      <Button
                        onClick={() =>
                          generateFamilyPlain(location?.name, location?.address)
                        }
                        variant="outline"
                        size="xs"
                      >
                        Plain Family
                      </Button>
                      <Button
                        onClick={() =>
                          generateFamilyBySPOzamizProv(
                            location?.name,
                            location?.address
                          )
                        }
                        variant="outline"
                        size="xs"
                      >
                        AR (Ozamiz Prov)
                      </Button>
                      <Button
                        onClick={() =>
                          generateFamilyBySPOzamizProv(
                            location?.name,
                            location?.address,
                            Array.isArray(location?.purok) ? location.purok : []
                          )
                        }
                        variant="outline"
                        size="xs"
                      >
                        AR Ozamiz Prov (by purok)
                      </Button>
                      <Button
                        onClick={() =>
                          generateFamilyBySPOzamizCong(
                            location?.name,
                            location?.address
                          )
                        }
                        variant="outline"
                        size="xs"
                      >
                        AR (Ozamiz Cong)
                      </Button>
                      {location.address.trim().toUpperCase() ===
                        'OZAMIZ CITY' && (
                        <Button
                          onClick={() =>
                            generatePayrollOzamiz(
                              location?.name,
                              location?.address
                            )
                          }
                          variant="outline"
                          size="xs"
                        >
                          Payroll
                        </Button>
                      )}
                      {/* families.adm_sp_id is filled for Ozamiz City only */}
                      {location.address.trim().toUpperCase() ===
                        'OZAMIZ CITY' && (
                        <Button
                          onClick={() =>
                            generateFamilyBySPGuideOzamiz(
                              location?.name,
                              location?.address
                            )
                          }
                          variant="outline"
                          size="xs"
                        >
                          AR (Ozamiz SP Guide)
                        </Button>
                      )}
                    </>
                  )}
                  {owner && (
                    <Button
                      onClick={() =>
                        generateFamilyBySPCong(
                          location?.name,
                          location?.address
                        )
                      }
                      variant="outline"
                      size="xs"
                    >
                      AR (D2 Cong)
                    </Button>
                  )}
                  <Button
                    onClick={() =>
                      generateFamilyBySPGuideD2(
                        location?.name,
                        location?.address
                      )
                    }
                    variant="outline"
                    size="xs"
                  >
                    SP Guide (D2)
                  </Button>
                </>
              )}
            </>
          )}
        </div>
        <div className="border-t lg:border-t-0">
          <OverviewBarGraph locationId={location?.id} />
        </div>
        <div className="p-4 border-t">
          <h1 className="text-lg font-semibold">Users</h1>
          <LocationUsers location={location} />
        </div>
      </div>
    </div>
  )
}
