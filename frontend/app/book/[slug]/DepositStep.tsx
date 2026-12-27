'use client';

import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { useEffect, useState } from 'react';
import { PUBLIC_API_URL } from '../../lib/api';

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);

export default function DepositStep({
    appointmentId,
    paymentToken,
    amountCents,
    onPaid,
}: {
    appointmentId: string;
    paymentToken: string;
    amountCents: number;
    onPaid: () => void;
}) {
    const [clientSecret, setClientSecret] = useState<string | null>(null);

    useEffect(() => {
        fetch(`${PUBLIC_API_URL}/payments/create-intent`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ appointmentId, paymentToken }),
        })
            .then((r) => r.json())
            .then((d) => setClientSecret(d.clientSecret));
    }, [appointmentId, paymentToken]);

    if (!clientSecret) return <p className="mt-6 text-sm text-neutral-500">Setting up payment…</p>;

    return (
        <Elements stripe={stripePromise} options={{ clientSecret }}>
            <InnerForm
                amountCents={amountCents}
                appointmentId={appointmentId}
                paymentToken={paymentToken}
                onPaid={onPaid}
            />
        </Elements>
    );
}

function InnerForm({
    amountCents,
    appointmentId,
    paymentToken,
    onPaid,
}: {
    amountCents: number;
    appointmentId: string;
    paymentToken: string;
    onPaid: () => void;
}) {
    const stripe = useStripe();
    const elements = useElements();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function pay(e: React.FormEvent) {
        e.preventDefault();
        if (!stripe || !elements) return;
        setLoading(true);
        setError('');

        const { error: confirmError } = await stripe.confirmPayment({
            elements,
            redirect: 'if_required',
        });

        if (confirmError) {
            setError(confirmError.message ?? 'Payment failed');
            setLoading(false);
            return;
        }

        // Browser says success — now poll the backend, which only flips
        // depositStatus after the webhook fires. This is the authoritative check.
        for (let i = 0; i < 10; i++) {
            const res = await fetch(`${PUBLIC_API_URL}/payments/status/${appointmentId}`, {
                headers: { 'x-payment-token': paymentToken },
            });
            const data = await res.json();
            if (data.depositStatus === 'paid') {
                onPaid();
                return;
            }
            await new Promise((r) => setTimeout(r, 800));
        }
        setError('Payment is processing. We will email you when confirmed.');
        setLoading(false);
    }

    return (
        <form onSubmit={pay} className="mt-6 space-y-4">
            <PaymentElement />
            {error && <p className="text-sm text-red-600">{error}</p>}
            <button
                type="submit"
                disabled={!stripe || loading}
                className="w-full rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
                {loading ? 'Charging…' : `Pay €${(amountCents / 100).toFixed(2)} deposit`}
            </button>
            <p className="text-xs text-neutral-500">
                Test card: 4242 4242 4242 4242, any future expiry and CVC.
            </p>
        </form>
    );
}