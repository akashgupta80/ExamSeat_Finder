package com.seatfinder.seat_finder.repository;

import com.seatfinder.seat_finder.entity.Feedback;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface FeedbackRepository
        extends JpaRepository<Feedback, Long> {

    Optional<Feedback> findByReplyToken(String replyToken);
}