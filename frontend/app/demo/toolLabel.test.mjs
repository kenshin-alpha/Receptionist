import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toolLabel } from './toolLabel.mjs';

test('check_availability → "Checked availability"', () => {
    assert.equal(toolLabel({ name: 'check_availability', result: { slots: [] }, succeeded: true }), 'Checked availability');
});

test('book_appointment proposal → "Asked to confirm", not "Booked the appointment"', () => {
    const label = toolLabel({
        name: 'book_appointment',
        result: { status: 'awaiting_confirmation', label: 'Thursday 7 January, 14:30' },
        succeeded: true,
    });
    assert.equal(label, 'Asked to confirm');
    assert.notEqual(label, 'Booked the appointment');
});

test('reschedule_appointment proposal → "Asked to confirm"', () => {
    assert.equal(
        toolLabel({
            name: 'reschedule_appointment',
            result: { status: 'awaiting_confirmation', label: 'Thursday 7 January, 14:30' },
            succeeded: true,
        }),
        'Asked to confirm',
    );
});

test('cancel_appointment proposal → "Asked to confirm", never "Cancelled the appointment"', () => {
    const label = toolLabel({
        name: 'cancel_appointment',
        result: { status: 'awaiting_confirmation', label: 'Thursday 7 January, 14:30' },
        succeeded: true,
    });
    assert.equal(label, 'Asked to confirm');
    assert.notEqual(label, 'Cancelled the appointment');
});

test('confirm_pending_action with kind=book → "Booked"', () => {
    assert.equal(
        toolLabel({
            name: 'confirm_pending_action',
            result: { kind: 'book', appointmentId: 'a1', label: 'Thursday 7 January, 14:30' },
            succeeded: true,
        }),
        'Booked',
    );
});

test('confirm_pending_action with kind=reschedule → "Rescheduled"', () => {
    assert.equal(
        toolLabel({
            name: 'confirm_pending_action',
            result: { kind: 'reschedule', appointmentId: 'a1', label: 'x' },
            succeeded: true,
        }),
        'Rescheduled',
    );
});

test('confirm_pending_action with kind=cancel → "Cancelled"', () => {
    assert.equal(
        toolLabel({
            name: 'confirm_pending_action',
            result: { kind: 'cancel', appointmentId: 'a1', label: 'x' },
            succeeded: true,
        }),
        'Cancelled',
    );
});

test('discard_pending_action → "Discarded"', () => {
    assert.equal(toolLabel({ name: 'discard_pending_action', result: { cleared: true }, succeeded: true }), 'Discarded');
});

test('unknown tool → null (pill hidden)', () => {
    assert.equal(toolLabel({ name: 'something_else', result: {}, succeeded: true }), null);
});

test('missing call input → null', () => {
    assert.equal(toolLabel(null), null);
    assert.equal(toolLabel({}), null);
});
