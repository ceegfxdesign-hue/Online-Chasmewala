import mongoose from 'mongoose';

const paymentReceiptSchema = new mongoose.Schema(
  {
    // A gateway payment ID can be claimed only once, without relying on a
    // production-only secondary index.
    _id: { type: String, required: true },
    gatewayOrderId: { type: String, required: true },
    orderNumber: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['processing', 'completed'], default: 'processing' },
  },
  { timestamps: true }
);

export const PaymentReceipt = mongoose.models.PaymentReceipt || mongoose.model('PaymentReceipt', paymentReceiptSchema);
export default PaymentReceipt;
