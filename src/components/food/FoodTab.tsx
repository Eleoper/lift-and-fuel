import { useRef } from "react"
import { BudgetCard } from "./BudgetCard"
import { PhotoScan } from "./PhotoScan"
import { FoodForm, type FoodFormHandle } from "./FoodForm"
import { QuickAdd } from "./QuickAdd"
import { MealList } from "./MealList"

type Fill = { name: string; meal?: string; kcal: number; p: number; c: number; f: number }

export function FoodTab() {
  const formRef = useRef<FoodFormHandle>(null)

  function handleFill(food: Fill) {
    formRef.current?.fill(food)
  }

  return (
    <>
      <BudgetCard onFill={handleFill} />
      <PhotoScan />
      <QuickAdd onFill={handleFill} />
      <FoodForm ref={formRef} />
      <MealList />
    </>
  )
}
