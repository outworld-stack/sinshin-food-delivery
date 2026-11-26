// src/components/site/product-detail/ProductIngredients.tsx
import { memo } from 'react'
import { useI18n } from '#/i18n'
import { ProductDetailSection } from './ProductDetailSection'

interface ProductIngredientsProps {
  ingredients: string[]
}

export const ProductIngredients = memo(function ProductIngredients({ ingredients }: ProductIngredientsProps) {
  const { t } = useI18n()
  if (ingredients.length === 0) return null

  return (
    <ProductDetailSection title={t['pdetail.ingredients']} className="mt-8">
      <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {ingredients.map((ing) => (
          <li key={ing} className="flex items-center gap-2 text-gray-600 dark:text-gray-300 font-DanaMedium text-sm">
            <span className="w-2 h-2 rounded-full bg-primary dark:bg-dark-primary shrink-0"></span>
            {ing}
          </li>
        ))}
      </ul>
    </ProductDetailSection>
  )
})
