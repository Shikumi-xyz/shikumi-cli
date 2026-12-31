# ADR-0001: Reserve stock when the order is placed, not when it is paid

Paying takes the customer to the provider's page and can take minutes. If stock were only taken
when the payment succeeds, two customers could pay for the last item. So checkout reserves the
stock before the payment starts. A failed payment releases it, and so does the expiry job for an
order that is never paid.
