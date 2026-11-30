import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export interface ICollection {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  name: string;
  description?: string;
  files: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ICollectionDocument extends Omit<ICollection, '_id'>, Document {}

const collectionSchema = new Schema<ICollectionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    files: [
      {
        type: Schema.Types.ObjectId,
        ref: 'MediaFile',
      },
    ],
  },
  {
    timestamps: true,
  }
);

collectionSchema.index({ userId: 1, name: 1 });

export const Collection: Model<ICollectionDocument> = mongoose.model<ICollectionDocument>(
  'Collection',
  collectionSchema
);
