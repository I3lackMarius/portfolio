import {
  assertFinanceIdentifier,
  validateAccountDefinition,
} from './accounts.js';
import { assertMoney } from './money.js';

export const createTransferPair = ({
  transferId,
  tenantId: tenantIdValue,
  sourceAccount: sourceAccountValue,
  destinationAccount: destinationAccountValue,
  sourceAmount: sourceAmountValue,
  destinationAmount: destinationAmountValue,
  fee: feeValue,
}) => {
  const id = assertFinanceIdentifier(transferId, 'Transfer id');
  const tenantId = assertFinanceIdentifier(tenantIdValue, 'Transfer tenantId');
  const sourceAccount = validateAccountDefinition(sourceAccountValue);
  const destinationAccount = validateAccountDefinition(destinationAccountValue);
  if (
    sourceAccount.tenantId !== tenantId ||
    destinationAccount.tenantId !== tenantId
  ) {
    throw new RangeError('Transfer accounts must belong to the transfer tenant');
  }
  if (sourceAccount.id === destinationAccount.id) {
    throw new RangeError('A transfer requires two distinct accounts');
  }

  const sourceAmount = assertMoney(sourceAmountValue);
  const destinationAmount = assertMoney(destinationAmountValue);
  if (
    sourceAmount.amountMinor <= 0 ||
    destinationAmount.amountMinor <= 0
  ) {
    throw new RangeError('Transfer leg amounts must be positive magnitudes');
  }
  if (sourceAmount.currency !== sourceAccount.currency) {
    throw new RangeError('Source transfer currency must match the source account');
  }
  if (destinationAmount.currency !== destinationAccount.currency) {
    throw new RangeError(
      'Destination transfer currency must match the destination account',
    );
  }

  let fee;
  if (feeValue !== undefined && feeValue !== null) {
    if (!feeValue || typeof feeValue !== 'object') {
      throw new TypeError('Transfer fee must be an object');
    }
    const amount = assertMoney(feeValue.amount);
    if (amount.amountMinor <= 0 || amount.currency !== sourceAccount.currency) {
      throw new RangeError('Transfer fee must be positive and use the source currency');
    }
    if (!['included', 'separate'].includes(feeValue.treatment)) {
      throw new TypeError('Transfer fee treatment must be included or separate');
    }
    if (feeValue.treatment === 'included') {
      if (amount.amountMinor > sourceAmount.amountMinor) {
        throw new RangeError('An included fee cannot exceed the source transfer leg');
      }
      if (feeValue.transactionId !== undefined) {
        throw new TypeError('An included fee must not create another ledger entry');
      }
    } else {
      const feeTransaction = feeValue.transaction;
      if (!feeTransaction || typeof feeTransaction !== 'object') {
        throw new TypeError('A separate fee requires its ledger transaction');
      }
      const transactionId = assertFinanceIdentifier(
        feeTransaction.id,
        'Transfer fee transaction id',
      );
      if (
        feeTransaction.tenantId !== tenantId ||
        feeTransaction.accountId !== sourceAccount.id ||
        feeTransaction.amountMinor !== -amount.amountMinor ||
        feeTransaction.currency !== sourceAccount.currency
      ) {
        throw new RangeError(
          'Separate fee transaction must decrease the source account by the fee amount',
        );
      }
      fee = {
        amount,
        treatment: feeValue.treatment,
        transactionId,
      };
    }
    if (feeValue.treatment === 'included') {
      fee = { amount, treatment: feeValue.treatment };
    }
  }

  return {
    transferId: id,
    tenantId,
    source: {
      accountId: sourceAccount.id,
      amount: {
        amountMinor: -sourceAmount.amountMinor,
        currency: sourceAmount.currency,
      },
    },
    destination: {
      accountId: destinationAccount.id,
      amount: destinationAmount,
    },
    ...(fee ? { fee } : {}),
  };
};
