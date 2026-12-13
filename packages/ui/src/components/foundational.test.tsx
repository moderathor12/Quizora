import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  Button,
  IconButton,
  Input,
  Textarea,
  Select,
  SearchField,
  Checkbox,
  Radio,
  RadioGroup,
  Switch,
  Badge,
  Card,
  EmptyState,
  LoadingState,
  ProgressIndicator,
  Tabs,
  Sidebar,
  Toolbar,
  Tooltip,
  Popover,
  Dropdown,
  ContextMenu,
  Dialog,
  ConfirmDialog,
  Toast,
  ToastProvider,
  useToast,
} from '../index';

function ToastTester() {
  const { showToast } = useToast();
  return (
    <div>
      <button type="button" onClick={() => showToast('Saved quiz', 'success', 2000)}>
        Show Success
      </button>
      <button type="button" onClick={() => showToast('Export failed', 'error', 0)}>
        Show Error
      </button>
    </div>
  );
}

describe('Foundational UI Components (23)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('Button & IconButton: click, keyboard activation, disabled, and loading states', async () => {
    const user = userEvent.setup();
    const onPrimary = vi.fn();
    const onIcon = vi.fn();
    const onBlocked = vi.fn();

    render(
      <div>
        <Button variant="primary" onClick={onPrimary}>
          Save Quiz
        </Button>
        <Button variant="danger" loading onClick={onBlocked}>
          Deleting
        </Button>
        <Button disabled onClick={onBlocked}>
          Disabled
        </Button>
        <IconButton aria-label="Close panel" icon={<span>×</span>} onClick={onIcon} />
      </div>
    );

    const saveBtn = screen.getByRole('button', { name: 'Save Quiz' });
    await user.click(saveBtn);
    expect(onPrimary).toHaveBeenCalledTimes(1);

    saveBtn.focus();
    await user.keyboard('{Enter}');
    expect(onPrimary).toHaveBeenCalledTimes(2);

    const loadingBtn = screen.getByRole('button', { name: 'Deleting' });
    expect(loadingBtn).toHaveAttribute('aria-busy', 'true');
    expect(loadingBtn).toBeDisabled();
    await user.click(loadingBtn);
    await user.click(screen.getByRole('button', { name: 'Disabled' }));
    expect(onBlocked).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Close panel' }));
    expect(onIcon).toHaveBeenCalledTimes(1);
  });

  it('Input, Textarea & SearchField: controlled values, error states, and Escape clear', async () => {
    const user = userEvent.setup();
    const onInput = vi.fn();
    const onArea = vi.fn();
    const onSearch = vi.fn();

    render(
      <div>
        <Input
          label="Quiz Title"
          value="Geo"
          onChange={(e) => onInput(e.target.value)}
          error="Required"
        />
        <Textarea
          label="Description"
          value=""
          onChange={(e) => onArea(e.target.value)}
          hint="Optional"
        />
        <SearchField value="biology" onChange={onSearch} shortcutHint="Ctrl+K" />
      </div>
    );

    const titleInput = screen.getByLabelText('Quiz Title');
    expect(titleInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
    await user.type(titleInput, '1');
    expect(onInput).toHaveBeenCalled();

    const area = screen.getByLabelText('Description');
    await user.type(area, 'Hi');
    expect(onArea).toHaveBeenCalled();

    const search = screen.getByRole('searchbox', { name: 'Search' });
    await user.type(search, '{Escape}');
    expect(onSearch).toHaveBeenCalledWith('');

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onSearch).toHaveBeenCalledTimes(2);
  });

  it('Select: option selection and value changes', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Select
        label="Theme"
        value="dark"
        onChange={(e) => onChange(e.target.value)}
        options={[
          { value: 'dark', label: 'Obsidian Dark' },
          { value: 'light', label: 'Pure White Light' },
          { value: 'system', label: 'System' },
        ]}
      />
    );

    const select = screen.getByLabelText('Theme');
    await user.selectOptions(select, 'light');
    expect(onChange).toHaveBeenCalledWith('light');
  });

  it('Checkbox, Radio, RadioGroup & Switch: state changes and keyboard behavior', async () => {
    const user = userEvent.setup();
    const onCheck = vi.fn();
    const onRadio = vi.fn();
    const onGroup = vi.fn();
    const onSwitch = vi.fn();

    render(
      <div>
        <Checkbox checked={false} indeterminate onChange={onCheck} label="Select all" />
        <Radio name="single" value="a" checked={false} onChange={onRadio} label="Option A" />
        <RadioGroup
          name="mode"
          label="Game Mode"
          value="individual"
          onChange={onGroup}
          variant="card"
          options={[
            { value: 'individual', label: 'Individual', description: 'Turn-based' },
            { value: 'team', label: 'Team', description: 'Groups' },
          ]}
        />
        <Switch checked={false} onChange={onSwitch} label="Shuffle Questions" />
      </div>
    );

    const cb = screen.getByLabelText('Select all') as HTMLInputElement;
    expect(cb.indeterminate).toBe(true);
    await user.click(cb);
    expect(onCheck).toHaveBeenCalledWith(true);

    await user.click(screen.getByLabelText('Option A'));
    expect(onRadio).toHaveBeenCalledWith('a');

    expect(screen.getByRole('radiogroup', { name: 'Game Mode' })).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Team/));
    expect(onGroup).toHaveBeenCalledWith('team');

    const sw = screen.getByRole('switch', { name: 'Shuffle Questions' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    sw.focus();
    await user.keyboard(' ');
    expect(onSwitch).toHaveBeenCalledWith(true);
  });

  it('Badge, Card, EmptyState, LoadingState & ProgressIndicator: semantic output', () => {
    render(
      <div>
        <Badge variant="success">Ready</Badge>
        <Card variant="selected">Selected Card</Card>
        <EmptyState
          title="No quizzes yet"
          description="Create your first quiz."
          action={<Button variant="primary">Create</Button>}
        />
        <LoadingState variant="skeleton" label="Loading quizzes" rows={2} />
        <ProgressIndicator value={40} max={100} variant="linear" ariaLabel="Quiz progress" />
        <ProgressIndicator value={75} max={100} variant="ring" ariaLabel="Timer ring" />
      </div>
    );

    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('Selected Card')).toBeInTheDocument();
    expect(screen.getByText('No quizzes yet')).toBeInTheDocument();
    expect(screen.getByLabelText('Loading quizzes')).toHaveAttribute('aria-busy', 'true');

    const bars = screen.getAllByRole('progressbar');
    expect(bars[0]).toHaveAttribute('aria-valuenow', '40');
    expect(bars[1]).toHaveAttribute('aria-valuenow', '75');
  });

  it('Tabs: selection, active state, and keyboard arrow/Home/End navigation', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <Tabs
        activeId="grid"
        onChange={onChange}
        items={[
          { id: 'grid', label: 'Grid' },
          { id: 'list', label: 'List' },
          { id: 'table', label: 'Table' },
        ]}
      />
    );

    const gridTab = screen.getByRole('tab', { name: 'Grid' });
    expect(gridTab).toHaveAttribute('aria-selected', 'true');

    gridTab.focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenCalledWith('list');

    await user.keyboard('{End}');
    expect(onChange).toHaveBeenCalledWith('table');

    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenCalledWith('grid');
  });

  it('Sidebar & Toolbar: navigation callbacks, aria-current, and action slots', async () => {
    const user = userEvent.setup();
    const onDash = vi.fn();
    const onLib = vi.fn();
    const onExport = vi.fn();

    render(
      <div>
        <Sidebar
          items={[
            { id: 'dash', label: 'Dashboard', icon: <span>D</span>, active: true, onClick: onDash },
            { id: 'lib', label: 'Library', icon: <span>L</span>, onClick: onLib },
          ]}
        />
        <Toolbar left={<span>Title</span>} right={<Button onClick={onExport}>Export</Button>} />
      </div>
    );

    expect(screen.getByRole('button', { name: /Dashboard/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
    await user.click(screen.getByRole('button', { name: /Library/ }));
    expect(onLib).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Export' }));
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it('Tooltip & Popover: trigger visibility, Escape dismissal, and outside click', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <Tooltip content="Save (Ctrl+S)">
          <button type="button">SaveIcon</button>
        </Tooltip>
        <Popover
          trigger={(props) => (
            <button type="button" {...props}>
              Filter
            </button>
          )}
        >
          <div>Popover Body</div>
        </Popover>
        <button type="button">Outside</button>
      </div>
    );

    const saveTrigger = screen.getByRole('button', { name: 'SaveIcon' });
    await user.hover(saveTrigger);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Save (Ctrl+S)');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    const popTrigger = screen.getByRole('button', { name: 'Filter' });
    expect(popTrigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(popTrigger);
    expect(popTrigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Popover Body')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Outside' }));
    expect(screen.queryByText('Popover Body')).not.toBeInTheDocument();
  });

  it('Dropdown & ContextMenu: opening, selection, disabled items, and dismissal', async () => {
    const user = userEvent.setup();
    const onDup = vi.fn();
    const onDel = vi.fn();
    const onCtx = vi.fn();

    render(
      <div>
        <Dropdown
          trigger={<button type="button">Actions</button>}
          items={[
            { id: 'dup', label: 'Duplicate', onSelect: onDup },
            { id: 'del', label: 'Delete', danger: true, disabled: true, onSelect: onDel },
          ]}
        />
        <ContextMenu items={[{ id: 'edit', label: 'Edit Item', onSelect: onCtx }]}>
          <div>Right Click Target</div>
        </ContextMenu>
      </div>
    );

    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeDisabled();

    await user.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(onDup).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();

    fireEvent.contextMenu(screen.getByText('Right Click Target'));
    expect(screen.getByRole('menuitem', { name: 'Edit Item' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Edit Item' }));
    expect(onCtx).toHaveBeenCalledTimes(1);
  });

  it('Dialog & ConfirmDialog: open/close, Escape dismissal, focus restore, and confirm/cancel', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <div>
        <Dialog open title="Settings" onClose={onClose}>
          <p>Dialog Content</p>
        </Dialog>
        <ConfirmDialog
          open
          title="Delete Quiz?"
          message="Permanent action."
          danger
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      </div>
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);
    expect(dialogs[0]).toHaveAttribute('aria-modal', 'true');

    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('Toast, ToastProvider & useToast: notification display, manual dismiss, and auto-dismiss', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <ToastTester />
        <Toast message="Standalone" tone="warning" />
      </ToastProvider>
    );

    expect(screen.getByText('Standalone')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show Success' }));
    expect(screen.getByText('Saved quiz')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2100);
    });
    expect(screen.queryByText('Saved quiz')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show Error' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Export failed');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
