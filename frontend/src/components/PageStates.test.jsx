// H9-8 (#172): sabit sınırlı liste kesildiğinde uyarı gösterilir.
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { TruncatedNotice } from './PageStates'

describe('TruncatedNotice', () => {
  it('liste kesildiyse sınırı ve ipucunu gösterir', () => {
    render(<TruncatedNotice body={{ data: [], truncated: true, limit: 200 }} hint="Filtreyi daraltın." />)
    expect(screen.getByText('Liste 200 kayıtla sınırlı; tüm kayıtlar gösterilmiyor. Filtreyi daraltın.')).toBeInTheDocument()
  })

  it('liste kesilmediyse ya da veri yoksa hiçbir şey göstermez', () => {
    const { container, rerender } = render(<TruncatedNotice body={{ data: [], truncated: false, limit: 200 }} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<TruncatedNotice body={null} />)
    expect(container).toBeEmptyDOMElement()
  })
})
