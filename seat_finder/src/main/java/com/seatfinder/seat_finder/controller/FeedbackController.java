package com.seatfinder.seat_finder.controller;

import com.seatfinder.seat_finder.dto.FeedbackRequest;
import com.seatfinder.seat_finder.entity.Feedback;
import com.seatfinder.seat_finder.repository.FeedbackRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ResponseStatus;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;

@RestController
@RequestMapping("/api/feedback")
@CrossOrigin(origins = {
        "http://localhost:5500"
})
public class FeedbackController {

    private static final Pattern TOKEN =
            Pattern.compile("^[A-Za-z0-9-]{36}$");

    record TokenRequest(String token) {}

    private final FeedbackRepository repository;

    public FeedbackController(FeedbackRepository repository) {
        this.repository = repository;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, String> submitFeedback(
            @Valid @RequestBody FeedbackRequest request) {

        Feedback feedback = new Feedback();

        feedback.setRating(request.rating());
        feedback.setComment(request.comment().trim());

        String name = request.name() == null
                ? ""
                : request.name().trim();

        feedback.setName(name.isBlank() ? null : name);

        String token = UUID.randomUUID().toString();
        feedback.setReplyToken(token);

        repository.save(feedback);

        return Map.of(
                "message", "Thank you for your feedback.",
                "replyToken", token
        );
    }

    @PostMapping("/reply")
    public ResponseEntity<Map<String, String>> getReply(
            @RequestBody TokenRequest request) {

        Optional<Feedback> found = findByToken(request.token());

        if (found.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        Feedback feedback = found.get();

        boolean noReply = feedback.getReply() == null
                || feedback.getReply().isBlank();

        if (noReply || Boolean.TRUE.equals(feedback.getReplySeen())) {
            return ResponseEntity.noContent().build();
        }

        return ResponseEntity.ok(Map.of(
                "comment", feedback.getComment(),
                "reply", feedback.getReply()
        ));
    }

    @PostMapping("/reply/seen")
    public ResponseEntity<Void> markSeen(
            @RequestBody TokenRequest request) {

        findByToken(request.token()).ifPresent(feedback -> {
            feedback.setReplySeen(true);
            repository.save(feedback);
        });

        return ResponseEntity.noContent().build();
    }

    private Optional<Feedback> findByToken(String token) {
        if (token == null || !TOKEN.matcher(token).matches()) {
            return Optional.empty();
        }
        return repository.findByReplyToken(token);
    }
}