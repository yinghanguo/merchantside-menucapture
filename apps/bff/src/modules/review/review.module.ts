import { Module } from '@nestjs/common';
import { MessageStubService } from './message.stub';
import { ReviewService } from './review.service';

@Module({
  providers: [ReviewService, MessageStubService],
  exports: [ReviewService, MessageStubService],
})
export class ReviewModule {}
