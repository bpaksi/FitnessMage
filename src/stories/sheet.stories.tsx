import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { expect, userEvent, within } from 'storybook/test'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { ServingField, type OverlayStoryArgs } from './overlay-body'

function Example({ disabled, error }: OverlayStoryArgs) {
  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button>Move entry</Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Move entry</DrawerTitle>
          <DrawerDescription>Chicken grain bowl (1 bowl)</DrawerDescription>
        </DrawerHeader>
        <div className="px-4">
          <ServingField disabled={disabled} error={error} />
        </div>
        <DrawerFooter>
          <Button disabled={disabled}>Save</Button>
          <DrawerClose asChild>
            <Button variant="outline">Cancel</Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}

async function open(canvasElement: HTMLElement) {
  await userEvent.click(within(canvasElement).getByRole('button', { name: 'Move entry' }))
  const sheet = await within(document.body).findByRole('dialog')
  return within(sheet)
}

const meta = { title: 'Components/Sheets', component: Example } satisfies Meta<typeof Example>
export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}

export const Focus: Story = {
  play: async ({ canvasElement }) => {
    const sheet = await open(canvasElement)
    sheet.getByLabelText('Servings').focus()
    await userEvent.tab()
    await expect(sheet.getByRole('button', { name: 'Save' })).toHaveFocus()
  },
}

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}

export const Error: Story = {
  args: { error: true },
  play: async ({ canvasElement }) => {
    await open(canvasElement)
  },
}
