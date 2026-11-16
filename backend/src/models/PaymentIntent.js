import mongoose from 'mongoose';

const paymentIntentSchema = new mongoose.Schema(
  {
    // The gateway order ID is the document key, so it is unique even when
    // automatic secondary-index creation is disabled in production.
    _id: { type: String, required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    orderNumber: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 }, // smallest currency unit
    currency: { type: String, required: true, uppercase: true },
    checkoutHash: { type: String, required: true },
    status: { type: String, enum: ['pending', 'processing', 'completed', 'failed'], default: 'pending' },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const PaymentIntent = mongoose.models.PaymentIntent || mongoose.model('PaymentIntent', paymentIntentSchema);
export default PaymentIntent;
