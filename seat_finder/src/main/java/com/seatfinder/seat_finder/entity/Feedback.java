package com.seatfinder.seat_finder.entity;

import jakarta.persistence.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "feedback")
public class Feedback {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;


    @Column(nullable = false)
    private Integer rating;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String comment;

    @Column(name = "name", length = 100)
    private String name;

    @Column(
            name = "submitted_at",
            insertable = false,
            updatable = false
    )
    private LocalDateTime submittedAt;

    @Column(name = "reply_token", length = 64, unique = true)
    private String replyToken;

    @Column(columnDefinition = "TEXT")
    private String reply;

    @Column(name = "reply_seen")
    private Boolean replySeen = false;

    public Feedback() {
    }

    public Long getId() {
        return id;
    }

    public Integer getRating() {
        return rating;
    }

    public void setRating(Integer rating) {
        this.rating = rating;
    }

    public String getComment() {
        return comment;
    }

    public void setComment(String comment) {
        this.comment = comment;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public LocalDateTime getSubmittedAt() {
        return submittedAt;
    }

    public String getReplyToken() {
        return replyToken;
    }

    public void setReplyToken(String replyToken) {
        this.replyToken = replyToken;
    }

    public String getReply() {
        return reply;
    }

    public Boolean getReplySeen() {
        return replySeen;
    }

    public void setReplySeen(Boolean replySeen) {
        this.replySeen = replySeen;
    }
}