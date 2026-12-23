import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Modal from './Modal'

describe('Modal', () => {
  it('shows the title, the subtitle and the content', () => {
    render(
      <Modal title="تأكيد البلاغ" sub="راجعي البيانات" onClose={() => {}}>
        <p>محتوى النافذة</p>
      </Modal>
    )

    expect(screen.getByText('تأكيد البلاغ')).toBeInTheDocument()
    expect(screen.getByText('راجعي البيانات')).toBeInTheDocument()
    expect(screen.getByText('محتوى النافذة')).toBeInTheDocument()
  })

  it('exposes itself to screen readers as a modal dialog', () => {
    render(<Modal title="عنوان" onClose={() => {}} />)

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('calls onClose when the close button is clicked', () => {
    const onClose = vi.fn()
    render(<Modal title="عنوان" onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }))

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('calls onClose when the backdrop is clicked', () => {
    const onClose = vi.fn()
    const { container } = render(<Modal title="عنوان" onClose={onClose} />)

    fireEvent.mouseDown(container.firstChild)

    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('does not close when the click happens inside the dialog', () => {
    const onClose = vi.fn()
    render(<Modal title="عنوان" onClose={onClose} />)

    fireEvent.mouseDown(screen.getByRole('dialog'))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('hides the close button when there is no onClose handler', () => {
    render(<Modal title="عنوان" />)

    expect(screen.queryByRole('button', { name: 'إغلاق' })).not.toBeInTheDocument()
  })
})
