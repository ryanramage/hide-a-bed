import assert from 'node:assert/strict'
import test, { suite } from 'node:test'
import { withRetry } from './retry.mts'
import { OperationError, RetryableError } from './utils/errors.mts'

suite('withRetry', () => {
  test('resolves when the wrapped function succeeds without retries', async () => {
    let count = 0
    const fn = async (value: string) => {
      count += 1
      return value
    }

    const wrapped = withRetry(fn)
    const result = await wrapped('ok')

    assert.strictEqual(result, 'ok')
    assert.strictEqual(count, 1)
  })

  test('retries on RetryableError until success', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      if (attempts < 3) {
        throw new RetryableError('temporary', 503)
      }
      return 'done'
    }

    const wrapped = withRetry(fn, { initialDelay: 0, maxDelay: 0 })
    const result = await wrapped()

    assert.strictEqual(result, 'done')
    assert.strictEqual(attempts, 3)
  })

  test('propagates non retryable errors immediately', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      throw new Error('fatal')
    }

    const wrapped = withRetry(fn, { initialDelay: 0, maxDelay: 0 })

    await assert.rejects(
      () => wrapped(),
      (err: unknown) => {
        return err instanceof Error && !(err instanceof RetryableError) && err.message === 'fatal'
      }
    )
    assert.strictEqual(attempts, 1)
  })

  test('throws after exceeding the maximum retries', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      throw new RetryableError('still failing', 503)
    }

    const wrapped = withRetry(fn, {
      maxRetries: 2,
      initialDelay: 0,
      maxDelay: 0
    })

    await assert.rejects(
      () => wrapped(),
      (err: unknown) => {
        return err instanceof RetryableError && err.message === 'still failing'
      }
    )
    assert.strictEqual(attempts, 3)
  })

  test('retries transient auth errors up to the default maxAuthRetries limit', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      if (attempts <= 3) {
        throw new OperationError('temporary unauthorized', {
          operation: 'get',
          statusCode: 401
        })
      }
      return 'done'
    }

    const wrapped = withRetry(fn, {
      initialDelay: 0,
      maxDelay: 0,
      maxRetries: 10
    })

    const result = await wrapped()

    assert.strictEqual(result, 'done')
    assert.strictEqual(attempts, 4)
  })

  test('bounds transient auth retries by default even when maxRetries is higher', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      throw new OperationError('still unauthorized', {
        operation: 'get',
        statusCode: 401
      })
    }

    const wrapped = withRetry(fn, {
      initialDelay: 0,
      maxDelay: 0,
      maxRetries: 10
    })

    await assert.rejects(
      () => wrapped(),
      (err: unknown) => err instanceof OperationError && err.statusCode === 401
    )
    assert.strictEqual(attempts, 4)
  })

  test('respects custom maxAuthRetries including 0 and caps at maxRetries', async () => {
    let zeroAttempts = 0
    const noAuthRetry = withRetry(
      async () => {
        zeroAttempts += 1
        throw new OperationError('unauthorized', { operation: 'get', statusCode: 401 })
      },
      { initialDelay: 0, maxDelay: 0, maxRetries: 5, maxAuthRetries: 0 }
    )
    await assert.rejects(
      () => noAuthRetry(),
      (err: unknown) => err instanceof OperationError && err.statusCode === 401
    )
    assert.strictEqual(zeroAttempts, 1)

    let cappedAttempts = 0
    const cappedByMaxRetries = withRetry(
      async () => {
        cappedAttempts += 1
        throw new OperationError('forbidden', { operation: 'get', statusCode: 403 })
      },
      { initialDelay: 0, maxDelay: 0, maxRetries: 1, maxAuthRetries: 3 }
    )
    await assert.rejects(
      () => cappedByMaxRetries(),
      (err: unknown) => err instanceof OperationError && err.statusCode === 403
    )
    assert.strictEqual(cappedAttempts, 2)
  })

  test('does not spend auth retry budget on non-auth retryable errors', async () => {
    let attempts = 0
    const fn = async () => {
      attempts += 1
      if (attempts === 1) {
        throw new RetryableError('service unavailable', 503)
      }
      if (attempts === 2) {
        throw new OperationError('temporary unauthorized', {
          operation: 'get',
          statusCode: 401
        })
      }
      return 'done'
    }

    const wrapped = withRetry(fn, {
      initialDelay: 0,
      maxDelay: 0,
      maxRetries: 5,
      maxAuthRetries: 1
    })

    const result = await wrapped()

    assert.strictEqual(result, 'done')
    assert.strictEqual(attempts, 3)
  })

  test('enforces maxAuthRetries even on RetryableError with 401/403 status', async () => {
    let attempts = 0
    const wrapped = withRetry(
      async () => {
        attempts += 1
        throw new RetryableError('Unauthorized', 401)
      },
      { initialDelay: 0, maxDelay: 0, maxRetries: 5, maxAuthRetries: 0 }
    )

    await assert.rejects(
      () => wrapped(),
      (err: unknown) => err instanceof RetryableError && err.statusCode === 401
    )
    assert.strictEqual(attempts, 1)
  })
})
